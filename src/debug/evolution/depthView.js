export const choices=[
 ['b1','龍裔戰士','熔鱗換勢','近身承壓換遠攻。Q 穿透、W 退守、E 延遲落焰。冷卻共用。','formQ'],
 ['b2','鏡像刺客','第二道足跡','鏡衛沿足跡束足，普通攻擊可擊碎它。','trace'],
 ['b3','冰霜術士','合冰','冰爆與冰帶交集可束足一次，提前撤出可避。','freeze'],
 ['b4','末日槍神','最後一匣','Q 一發，E 最多五發。剩一發保留給 Q，空匣需兩秒。','reload'],
 ['b5','血脈共鳴','凝脈轉注','優先輸血。無人急需救援時可消耗七成儲備束縛近敵。','clot'],
 ['r1','天空騎士','風脊航道','飛往友軍受威脅時的位置，隊友仍在落點附近才獲保護。','launch'],
 ['r2','電光刺客','迴路折躍','Q 後兩段折躍，失去視野、低血、牆阻或控制會取消。','arc'],
 ['r3','石衛','逆向岩脊','首位進入岩脊者決定方向，另一側接觸可觸發束足。','fault'],
 ['r4','月影獵手','鉤月合線','W 刻印後換角命中消耗，生命安全時可追身。','consume'],
 ['r5','靈魂共鳴','雙脈寄連','E 建立短鏈，以自身護盾補給較危險的盟友，離開十格斷開。','relay']
];
export const arrivals=[
 ['mingyun','命運占卜師','星盤留契','W 記下生命，2.5 秒後限量回補損失。離開五格或打斷施術者可拆解。','rewind'],
 ['huanjing','幻境織夢','雙向夢門','E 為盟友留下四秒歸途。受壓時才回到安全錨點，敵人可占住出口。','returnHome'],
 ['leimingcf','雷鳴衝鋒','逐雷定線','E 突進後兩拍命中同一人，沿原來的雷軸束足。橫移、免控或隱匿可破。','pin'],
 ['fuwenbianzhi','符文編織','異墨轉印','目擊可轉印的敵方 Q 後，十二秒內可借用一次。沿用自己的等級與冷卻。','invoke'],
 ['hunpo','魂魄使者','遺響披掛','擊殺或標記助殺後靠近殘魂，十秒內 E 轉為穿線或突襲。敵人可封鎖殘魂。','mantle']
];
export const ids=['longyi','jingxiang','bingshuang','mori','xuemai','tiankong','dianguang','stoneguard','yueying','linghun'];
export const names={castBlade:'拋刃',reel:'逆線收刃',thread:'落印',eraseRune:'封印消散',stalk:'伏身蓄撲',sidestep:'選擇避讓',juke:'獵狼撲空',packDone:'獵群收勢',breakArc:'取消風步',press:'搶占彈芯',returnFire:'回收後命中',lead:'支援預判',redirect:'折翼改航',scatter:'避開落點',prism:'架鏡',prismGone:'折鏡失效',bend:'偏折射線',weave:'結網',knotted:'繫錨',extract:'牽引脫險',vortex:'風場',carve:'迴弦',tailwind:'借風',pack:'釋放獵狼',bite:'獵狼出擊',huntWolf:'攔截獵狼',wolfDown:'獵狼陣亡',lostTrail:'追獵結束',eject:'拋出彈芯',cut:'斜切',recover:'回收彈芯',contest:'敵方壓匣',expireCell:'放棄回收',forecast:'星盤立契',rewind:'回補損失',expire:'印記結束',anchor:'歸途錨點',returnHome:'安全折返',seal:'歸途封閉',rail:'雷軸展開',contact:'首擊',pin:'定線束足',veer:'脫離雷軸',deflect:'抵抗束足',inscribe:'刻錄敵招',invoke:'轉印施放',remnant:'遺響浮現',deny:'殘魂遭封',mantle:'接管姿態',possess:'遺響出擊',formR:'覆翼群護',interpose:'牽引護援',dry:'裝填中',formQ:'穿鱗矢',formW:'退翼盾',formE:'落焰',breakClone:'鏡衛擊碎',chip:'鏡衛受創',dissolve:'消散',clot:'凝血束縛',crescent:'月刻',consume:'合線束足',lost:'月刻消退',pursuit:'追身',resist:'免控',charge:'首段突進',arc:'折躍',cancel:'中止',launch:'起飛',glide:'滑翔',land:'落地',rescue:'護援',ground:'迫降',volley:'射擊',reload:'換匣',loaded:'裝填完成',link:'寄連',unlink:'斷開',relay:'轉盾',ridge:'地帶展開',prime:'定向',fault:'反向束足',freeze:'合冰束足'};
// Timings and reading rules are shared with the career battle view and the replay.
export {times,until,projectCasts,readCues} from '../../battle/moba/presentation/mechanics/cueData.js';
