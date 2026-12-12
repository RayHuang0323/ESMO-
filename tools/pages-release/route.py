"""Check live routing and the exact Actions artifact before deploy."""
import argparse
import json
import os
from pathlib import Path
import subprocess

from verify import require, digest

REPO = 'RayHuang0323/ESMO-'
SITE = 'https://rayhuang0323.github.io/ESMO-/'
LEGACY = 307104926
WORKFLOW = 'publish-approved-pages.yml'
NON_TERMINAL = ('queued', 'in_progress', 'requested', 'waiting', 'pending')


def api(path):
    return json.loads(subprocess.check_output(['gh','api',f'repos/{REPO}/{path}']))


def identity(repo, ref, event, attempt, workflow_ref):
    require((repo,ref,event,attempt) == (REPO,'refs/heads/main','workflow_dispatch','1'),
            'deployment requires a new manual run on official main')
    require(workflow_ref == f'{REPO}/.github/workflows/{WORKFLOW}@refs/heads/main',
            'unexpected deployment workflow')


def main_protection(get):
    rules = get('rules/branches/main?per_page=100')
    groups = {}
    for rule in rules:
        groups.setdefault(rule['ruleset_id'], []).append(rule)
    for ruleset_id, group in groups.items():
        entries = {rule['type']: rule.get('parameters', {}) for rule in group}
        if not {'pull_request', 'deletion', 'non_fast_forward', 'required_status_checks'} <= entries.keys():
            continue
        pr, checks = entries['pull_request'], entries['required_status_checks']
        if pr.get('required_approving_review_count') != 0:
            continue
        required = checks.get('required_status_checks', [])
        if not checks.get('strict_required_status_checks_policy') or not any(
            check.get('context') == 'validate-public-release' and
            isinstance(check.get('integration_id'), int) and check['integration_id'] > 0
            for check in required
        ):
            continue
        settings = get(f'rulesets/{ruleset_id}')
        if settings.get('name') == 'ESMO public main' and settings.get('enforcement') == 'active' and not settings.get('bypass_actors'):
            return
    raise ValueError('main requires active solo PR, pinned CI, deletion and force-push protection')



def route(get, head, tag):
    main = get('branches/main')
    require(main['commit']['sha'] == head, 'origin/main moved')
    main_protection(get)
    pages = get('pages')
    require(pages['build_type'] == 'workflow' and pages['html_url'].rstrip('/')+'/' == SITE,
            'Pages must use Actions on the original website')
    env = get('environments/github-pages')
    require(env.get('deployment_branch_policy',{}).get('custom_branch_policies') is True,
            'github-pages must restrict deployment sources')
    require(env.get('can_admins_bypass') is False, 'github-pages admin bypass must be disabled')
    require(any(r['type']=='required_reviewers' and r.get('prevent_self_review') is False
                and any(member.get('reviewer', {}).get('login') == 'RayHuang0323' for member in r.get('reviewers', [])) for r in env['protection_rules']),
            'github-pages requires an environment reviewer')
    branches = get('environments/github-pages/deployment-branch-policies')
    require(branches['total_count'] == 1 and
            {(p['name'],p['type']) for p in branches['branch_policies']} == {('main','branch')},
            'github-pages must accept only main and no tags')
    legacy = get(f'actions/workflows/{LEGACY}')
    require(legacy['id'] == LEGACY and legacy['path'] == '.github/workflows/deploy.yml'
            and legacy['state'] == 'disabled_manually',
            'legacy build/deploy workflow is not disabled')
    for status in NON_TERMINAL:
        require(get(f'actions/workflows/{LEGACY}/runs?status={status}&per_page=1')['total_count'] == 0,
                'legacy deployment run is still active')
    require(get(f'commits/{tag}')['sha'] == head, 'published release tag must point at reviewed public main')
    release = get(f'releases/tags/{tag}')
    require(release['tag_name'] == tag and not release['draft'] and not release['prerelease'],
            'missing approved published release asset')


def artifact(record, head, run_id, name, sha):
    run = record.get('workflow_run') or {}
    require(record['name'] == name and record.get('expired') is False and
            run.get('head_sha') == head and str(run.get('id')) == run_id and
            digest(sha,64) and record.get('digest') == f'sha256:{sha}',
            'GitHub Actions artifact identity or digest mismatch')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--artifact-id')
    parser.add_argument('--artifact-name')
    parser.add_argument('--artifact-digest')
    args = parser.parse_args()
    policy = json.loads((Path(__file__).resolve().parents[2]/'pages-release/approval.json').read_bytes())
    env = os.environ
    identity(env['GITHUB_REPOSITORY'],env['GITHUB_REF'],env['GITHUB_EVENT_NAME'],
             env['GITHUB_RUN_ATTEMPT'],env['GITHUB_WORKFLOW_REF'])
    head = env['GITHUB_SHA']
    route(api,head,policy['tag'])
    if args.artifact_id:
        require(args.artifact_id.isdecimal() and args.artifact_name and args.artifact_digest, 'artifact identity required')
        artifact(api(f'actions/artifacts/{args.artifact_id}'),head,env['GITHUB_RUN_ID'],
                 args.artifact_name,args.artifact_digest)
    print(f'PAGES_ROUTE RESULT=PASS main={head} tag={policy["tag"]}')


if __name__ == '__main__':
    main()
