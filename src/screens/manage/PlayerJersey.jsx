import React from 'react';
import './playerJersey.css';

export default function Jersey({player,size=38,ring='var(--player-accent,#a78bfa)'}) {
  const initials=Array.from((player.name??'').trim()).slice(0,2).join('').toUpperCase();
  return <span aria-hidden="true" className="camp-id" style={{width:size,height:size,fontSize:size*.32,'--trim':ring}}>{initials}</span>;
}
