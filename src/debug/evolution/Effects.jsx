import React from 'react';
import LegacyCues from '../../battle/ui/SpecialMechanicOverlay.jsx';
import MechanicEffects from '../../battle/moba/presentation/mechanics/MechanicEffects.jsx';

// Private observer layer: the effects are the ones of the career battle view, drawn for the hero that is followed here.
export default function Effects({source,...props}){
  return <>
    {source.originalCues&&<LegacyCues source={source} {...props}/>}
    <MechanicEffects practice={source.practice} {...props}/>
  </>;
}
