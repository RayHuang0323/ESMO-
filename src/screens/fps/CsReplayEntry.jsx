import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import EsportsFPS3D, { prepareCsReplayView } from '../../battle/fps/EsportsFPS3D.jsx';
import { GC } from '../../ui/theme.js';
import '../../battle/fps/fpsBattleHud.css';
import './csReplayEntry.css';

class PlaybackBoundary extends React.Component {
  state = { failed:false };
  static getDerivedStateFromError() { return { failed:true }; }
  render() {
    if (this.state.failed) return <>{this.props.header}<p className="cs-file-status" role="alert">無法顯示這場重播。請關閉後改選其他重播檔。</p></>;
    return this.props.children;
  }
}

function FileHeader({ close, controls }) {
  return <header>
    <button type="button" onClick={close}>← 離開重播</button>
    <strong id="cs-file-title">重播中心</strong>
    {controls && <div className="cs-file-controls" role="group" aria-label="重播快選">
      <button type="button" onClick={()=>controls.skip(-10)} aria-label="重播倒退 10 秒">−10s</button>
      <button type="button" onClick={controls.toggle} aria-label={controls.playing?'暫停重播':'播放重播'}>
        {controls.playing?'暫停':'播放'}
      </button>
      <button type="button" onClick={()=>controls.skip(10)} aria-label="重播快進 10 秒">+10s</button>
      {controls.rounds?.size>1&&<select aria-label="跳到回合開局" value={controls.round-1}
        onChange={e=>controls.jumpRound(Number(e.target.value))}>
        {Array.from(controls.rounds.keys(),n=><option key={n} value={n}>R{n+1}</option>)}
      </select>}
      <button type="button" onClick={controls.analyze} aria-label="展開當局分析">R{controls.round} 分析</button>
    </div>}
    <span>本機檔案 · 不影響比賽進度</span>
  </header>;
}

function FileViewer({ file, close }) {
  const dialog = useRef(null);
  const [handle, setHandle] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current;
    const controller = new AbortController();
    el.showModal();
    prepareCsReplayView(file, controller.signal).then(value => {
      if (!controller.signal.aborted) setHandle(value);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      const message = reason?.message || '';
      setError(/^(無法讀取重播|重播檔過大|此瀏覽器|解壓後)/.test(message)
        ? message : '無法讀取重播檔，請確認檔案完整。');
    });
    return () => {
      controller.abort();
      el.close();
    };
  }, [file]);
  const dismiss = () => {
    dialog.current.close();
    close();
  };
  const header = <FileHeader close={dismiss}/>;
  return createPortal(
    <dialog ref={dialog} className="cs-file-view" aria-labelledby="cs-file-title"
      style={{background:GC.bg,color:GC.blueL,'--cs-local-accent':GC.gold,'--cs-local-panel':GC.card}}
      onCancel={event=>{event.preventDefault();dismiss();}}>
      {handle ? <PlaybackBoundary header={header}>
        <EsportsFPS3D embedded replayData={handle} renderReplayHeader={controls=><FileHeader close={dismiss} controls={controls}/>}/>
      </PlaybackBoundary> : <>{header}
        <p role={error?'alert':'status'} className="cs-file-status">{error || '正在讀取重播檔…'}</p>
      </>}
    </dialog>, document.body
  );
}

export default function CsReplayEntry() {
  const input = useRef(null);
  const trigger = useRef(null);
  const [file, open] = useState(null);
  const close = () => {
    open(null);
    trigger.current?.focus({preventScroll:true});
  };
  return <>
    <button ref={trigger} type="button" className="cs-prep-tab cs-file-open" data-testid="cs-open-local-replay"
      title="選擇本機 CS 重播檔（.json 或 .json.gz）" onClick={()=>input.current.click()}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 2 L13 8 3 14 Z" fill="currentColor"/>
      </svg>開啟重播
    </button>
    <input hidden type="file" ref={input} data-testid="cs-local-replay-input" accept=".json,.gz,application/json,application/gzip"
      onChange={event=>{
        const chosen=event.target.files?.[0];
        event.target.value='';
        if(chosen) open(chosen);
      }}/>
    {file && <FileViewer file={file} close={close}/>}
  </>;
}
