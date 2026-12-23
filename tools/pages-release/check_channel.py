"""Exercise fail-closed admission, including inputs which pass ZIP digest checks."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import stat
import struct
import tempfile
import unittest
import warnings
from zipfile import ZipFile, ZipInfo

import route
import verify

ROOT = Path(__file__).resolve().parents[2]
POLICY = json.loads((ROOT/'pages-release/approval.json').read_bytes())
NOW = verify.date(POLICY['assertedAt']) + timedelta(seconds=1)
HEAD = 'a'*40
TAG = POLICY['tag']
NAME = 'esmo-pages-123-1'
SHA = 'b'*64
IDENTITY = (route.REPO,'refs/heads/main','workflow_dispatch','1',
            f'{route.REPO}/.github/workflows/{route.WORKFLOW}@refs/heads/main')


def fixture_objects():
    result = {
        'branches/main': {'commit': {'sha': HEAD}, 'protected': True},
        'rules/branches/main?per_page=100': [
            {'ruleset_id':1,'type':'pull_request','parameters':{'required_approving_review_count':0}},
            {'ruleset_id':1,'type':'deletion'},
            {'ruleset_id':1,'type':'non_fast_forward'},
            {'ruleset_id':1,'type':'required_status_checks','parameters':{
                'strict_required_status_checks_policy':True,
                'required_status_checks':[{'context':'validate-public-release','integration_id':15368}]}},
        ],
        'rulesets/1': {'name':'ESMO public main','enforcement':'active','bypass_actors':[]},
        'pages': {'build_type': 'workflow', 'html_url': route.SITE},
        'environments/github-pages': {
            'deployment_branch_policy': {'custom_branch_policies': True},
            'can_admins_bypass': False,
            'protection_rules': [{'type': 'required_reviewers', 'prevent_self_review': False, 'reviewers': [{'reviewer': {'login':'RayHuang0323'}}]}],
        },
        'environments/github-pages/deployment-branch-policies': {
            'total_count': 1, 'branch_policies': [{'name':'main','type':'branch'}]},
        f'actions/workflows/{route.LEGACY}': {'state': 'disabled_manually','id':route.LEGACY,'path':'.github/workflows/deploy.yml'},
        f'commits/{TAG}': {'sha': HEAD},
        f'releases/tags/{TAG}': {'tag_name': TAG, 'draft': False, 'prerelease': False},
    }
    for status in route.NON_TERMINAL:
        result[f'actions/workflows/{route.LEGACY}/runs?status={status}&per_page=1'] = {'total_count': 0}
    return result


def mock_glb(image):
    structure = {'buffers':[{'byteLength':len(image)}], 'images':[{'bufferView':0}],
                 'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(image)}]}
    metadata = json.dumps(structure).encode()
    metadata += b' ' * (-len(metadata) % 4)
    image += b'\0' * (-len(image) % 4)
    chunks = struct.pack('<II',len(metadata),0x4e4f534a)+metadata+struct.pack('<II',len(image),0x004e4942)+image
    return struct.pack('<III',0x46546c67,2,12+len(chunks))+chunks


class ChannelTests(unittest.TestCase):
    def test_receipts(self):
        verify.validate_policy(POLICY,NOW)
        for key, bad, reason in [
            ('publicSourceSha','0'*40,'source commit mismatch'),
            ('receipts',POLICY['receipts'][:-1],'wrong release receipt set'),
            ('assertedAt','2100-01-01T00:00:00Z','future'),
        ]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError,reason):
                verify.validate_policy({**POLICY,key:bad},NOW)
        expired = min(verify.date(x['expiresAt']) for x in POLICY['receipts'])
        with self.assertRaisesRegex(ValueError,'expired'):
            verify.validate_policy(POLICY,expired)
        for key, bad in [('targetSha','e'*40),('status','FAIL')]:
            changed = deepcopy(POLICY)
            changed['receipts'][0][key] = bad
            with self.subTest(key=key), self.assertRaisesRegex(ValueError,'uncertified receipt'):
                verify.validate_policy(changed,NOW)

    def test_route(self):
        route.identity(*IDENTITY)
        route.route(fixture_objects().__getitem__,HEAD,TAG)
        for index, value in [(0,'other/repo'),(1,'refs/tags/fi-v1-public'),(2,'push'),(3,'2'),(4,'legacy.yml')]:
            identity = list(IDENTITY)
            identity[index] = value
            with self.subTest(index=index), self.assertRaises(ValueError):
                route.identity(*identity)
        for path, key, bad in [
            ('branches/main','commit',{'sha':'9'*40}),
            ('rulesets/1','bypass_actors',[{'actor_id':5}]),
            ('rulesets/1','enforcement','disabled'),
            ('pages','build_type','legacy'),
            ('pages','html_url','https://example.org/'),
            ('environments/github-pages','can_admins_bypass',True),
            ('environments/github-pages','protection_rules',[]),
            ('environments/github-pages/deployment-branch-policies','total_count',2),
            (f'actions/workflows/{route.LEGACY}','state','active'),
            (f'actions/workflows/{route.LEGACY}','state','deleted'),
            (f'actions/workflows/{route.LEGACY}','state','unknown'),
            (f'actions/workflows/{route.LEGACY}','id',123),
            (f'actions/workflows/{route.LEGACY}/runs?status=waiting&per_page=1','total_count',1),
            (f'commits/{TAG}','sha','9'*40),
            (f'releases/tags/{TAG}','draft',True),
        ]:
            fixtures = fixture_objects()
            fixtures[path][key] = bad
            with self.subTest(path=path,key=key), self.assertRaises(ValueError):
                route.route(fixtures.__getitem__,HEAD,TAG)
        fixtures = fixture_objects()
        fixtures['rules/branches/main?per_page=100'] = []
        with self.assertRaisesRegex(ValueError,'active solo PR'):
            route.route(fixtures.__getitem__,HEAD,TAG)

    def test_artifact_identity(self):
        row = {'name':NAME,'expired':False,'digest':f'sha256:{SHA}',
               'workflow_run':{'id':123,'head_sha':HEAD}}
        route.artifact(row,HEAD,'123',NAME,SHA)
        for key,bad in [('name','other'),('expired',True),('digest','sha256:'+'e'*64),
                        ('workflow_run',{'id':124,'head_sha':HEAD}),
                        ('workflow_run',{'id':123,'head_sha':'z'*40})]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError,'identity or digest'):
                route.artifact({**row,key:bad},HEAD,'123',NAME,SHA)

    def zip_case(self, files, denied=None, *, extra=None, expected=None):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            archive = directory/'candidate.zip'
            site = directory/'site'
            with warnings.catch_warnings(), ZipFile(archive,'w') as zip_file:
                warnings.filterwarnings('ignore',message='Duplicate name:')
                for name,data,mode in files + (extra or []):
                    entry = ZipInfo(name)
                    entry.create_system = 3
                    entry.external_attr = mode << 16
                    zip_file.writestr(entry,data)
            manifest = json.dumps({name:verify.sha(data) for name,data,_ in files}).encode()
            deny = json.dumps(denied or ['0'*64]).encode()
            policy = {
                'zipBytes':archive.stat().st_size,'zipSha256':verify.sha_file(archive),
                'manifestSha256':verify.sha(manifest),'restrictedSha256':verify.sha(deny),
                'files':len(json.loads(manifest)),
            }
            if expected:
                with self.assertRaisesRegex(ValueError,expected):
                    verify.verify_zip(archive,manifest,deny,policy,site)
                self.assertFalse(site.exists())
            else:
                self.assertEqual(verify.verify_zip(archive,manifest,deny,policy,site),len(files))
                self.assertEqual((site/'index.html').read_bytes(),b'normal')
                with self.assertRaisesRegex(ValueError,'ZIP SHA-256'):
                    verify.verify_zip(archive,manifest,deny,{**policy,'zipSha256':'3'*64})
                with self.assertRaisesRegex(ValueError,'manifest digest mismatch'):
                    verify.verify_zip(archive,manifest+b' ',deny,policy)
                with self.assertRaisesRegex(ValueError,'restricted digest list mismatch'):
                    verify.verify_zip(archive,manifest,deny+b' ',policy)
                bad_manifest = manifest.replace(verify.sha(b'normal').encode(), ('4'*64).encode())
                with self.assertRaisesRegex(ValueError,'member differs'):
                    verify.verify_zip(archive,bad_manifest,deny,{**policy,'manifestSha256':verify.sha(bad_manifest)})

    def test_zip(self):
        reg = stat.S_IFREG|0o644
        home = [('index.html',b'normal',reg)]
        image = b'restricted'
        self.zip_case(home+[('assets/model.glb',mock_glb(image),reg)])
        cases = [
            ('../escape.js',b'x',reg,'blocked asset path'),
            ('asset/.nested.js',b'x',reg,'blocked asset path'),
            ('asset/COn.js',b'x',reg,'blocked asset path'),
            ('assets/heroes/private.glb',b'x',reg,'blocked asset path'),
            ('old.blend',b'x',reg,'unsupported public file type'),
            ('other.webp',b'x',reg,'unsupported public file type'),
            ('assets/cs-arena-111.webp',b'x',reg,'unsupported public file type'),
            ('cs-arena-111.webp',b'x',reg,'unreviewed CS cover'),
            ('link.js',b'index.html',stat.S_IFLNK|0o777,'non-regular'),
            ('settings.js',b'sb_secret_0123456789abcd',reg,'configured credential'),
            ('settings.js',b'https://private-project.supabase.co',reg,'configured credential'),
            ('secret.svg',b'-----BEGIN PRIVATE KEY-----',reg,'configured credential'),
            ('logo.png',image,reg,'restricted asset digest'),
            ('assets/a.glb',mock_glb(image),reg,'restricted embedded image digest'),
        ]
        for name,data,mode,reason in cases:
            with self.subTest(path=name,reason=reason):
                self.zip_case(home+[(name,data,mode)],[verify.sha(image)],expected=reason)
        self.zip_case(home,extra=home,expected='colliding names')
        self.zip_case(home,extra=[('additional.js',b'x',reg)],expected='additional')
        self.zip_case(home+[('INDEX.HTML',b'x',reg)],expected='colliding names')

    def test_workflow_boundary(self):
        workflow = (ROOT/'.github/workflows/publish-approved-pages.yml').read_text(encoding='utf8')
        self.assertNotIn('npm ',workflow)
        self.assertNotIn('    push:',workflow)
        self.assertEqual(workflow.count('    id-token: write'),1)
        self.assertEqual(workflow.count('    pages: write'),1)
        self.assertEqual(workflow.count('needs: prepare'),1)
        retired = (ROOT/'.github/workflows/deploy.yml').read_text(encoding='utf8')
        self.assertIn('permissions: {}',retired)
        self.assertIn('workflow_dispatch:',retired)
        self.assertNotRegex(retired,r'\b(?:push|schedule|uses|environment|pages):')
        self.assertIn('exit 1',retired)


if __name__ == '__main__':
    unittest.main(verbosity=2)
