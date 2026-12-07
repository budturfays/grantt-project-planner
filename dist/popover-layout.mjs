export function positionPopover(panel, anchor, {align='start', maxWidth, minWidth, maxHeight}) {
  const viewport=window.visualViewport;
  const left=viewport?.offsetLeft??0, top=viewport?.offsetTop??0;
  const viewportWidth=viewport?.width??window.innerWidth, viewportHeight=viewport?.height??window.innerHeight;
  const right=left+viewportWidth, bottom=top+viewportHeight, margin=8, gap=4;
  const rect=anchor.getBoundingClientRect();
  const clips=['.dialog-body,.commandbar','.sheet-body','.board']
    .flatMap(selector=>anchor.closest(selector)?.getBoundingClientRect()??[]);
  const visibleTop=Math.max(top,...clips.map(clip=>clip.top)), visibleBottom=Math.min(bottom,...clips.map(clip=>clip.bottom));
  const visibleLeft=Math.max(left,...clips.map(clip=>clip.left)), visibleRight=Math.min(right,...clips.map(clip=>clip.right));
  if(rect.height===0||rect.width===0||rect.bottom<=visibleTop||rect.top>=visibleBottom||
      rect.right<=visibleLeft||rect.left>=visibleRight)return false;

  const width=Math.min(maxWidth,Math.max(minWidth,rect.width),viewportWidth-2*margin);
  if(width<=0)return false;
  const x=align==='end'?rect.right-width:rect.left;
  panel.style.width=width+'px';
  panel.style.left=Math.max(left+margin,Math.min(x,right-width-margin))+'px';
  const edges=panel.offsetHeight-panel.clientHeight;
  const height=Math.min(maxHeight,panel.scrollHeight+edges);
  const below=bottom-margin-rect.bottom-gap, above=rect.top-gap-top-margin;
  const openBelow=below>=height||below>=above;
  const available=Math.floor(openBelow?below:above);
  if(available<32)return false;
  panel.style.maxHeight=Math.min(maxHeight,available)+'px';
  panel.style.top=(openBelow?rect.bottom+gap:rect.top-gap-panel.offsetHeight)+'px';
  return true;
}
