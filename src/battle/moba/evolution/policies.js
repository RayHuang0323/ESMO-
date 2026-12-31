// Practice capabilities, independent of career rules and of the portable file envelope.
export const CREATIVE='hero.evolution.v1.3.creative';
export const V14='hero.evolution.v1.4';
export const V15='hero.evolution.v1.5';
export const V16='hero.evolution.v1.6';
export const hasField=v=>v===V14||hasCommitWindow(v);
export const hasRoutes=v=>v===CREATIVE||hasField(v);
export const hasCommitWindow=v=>v===V15||v===V16;
