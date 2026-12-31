import React from "react";
import { createRoot } from "react-dom/client";
import AppShell from "./AppShell.jsx";

const root=createRoot(document.getElementById('root'));
if(import.meta.env.DEV && document.getElementById('private-evolution') &&
    ['hero.evolution.v1.2.product1','hero.evolution.v1.3.creative','hero.evolution.v1.4','hero.evolution.v1.5','hero.evolution.v1.6'].includes(new URLSearchParams(location.search).get('practice'))){
  document.getElementById('private-evolution').hidden=true;
  import('./screens/moba/EvolutionPractice.jsx').then(({default:Practice})=>root.render(<Practice/>))
    .catch(()=>root.render(<a href={import.meta.env.BASE_URL}>練習場載入失敗，返回首頁</a>));
}else root.render(<AppShell />);
