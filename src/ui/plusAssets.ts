// Exclusive codes are also validated by the server; never infer entitlement from the code.
export const PLUS_AVATARS = Array.from({length:30},(_,i)=>`v2-${i}-${(i*7+2)%10}-${(i*3+1)%6}-${(i*2+1)%5}-${(i*5+1)%8}`);
export const PLUS_FRAMES = Array.from({length:15},(_,i)=>'plus-'+String(i+1).padStart(2,'0'));
export const PLUS_ACCENTS: Record<string,string> = {
  'plus-01':'#1b7169','plus-02':'#385a93','plus-03':'#926125','plus-04':'#9d435c',
  'plus-05':'#70478d','plus-06':'#a44833','plus-07':'#426c46','plus-08':'#296777',
  'plus-09':'#79523a','plus-10':'#9c6b23','plus-11':'#505a88','plus-12':'#a33d75'
};
export const PLUS_COVERS = Array.from({length:15},(_,i)=>`x-${i}-${i%9}`);
