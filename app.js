// PENUMBRA — App Logic
const state = { selectedOracles: new Set(), selectedShadow: null, simulation: null, svg: null, g: null, zoom: null, panelMode: 'ranking' };
const CHANNEL_COLORS = { twitter:'#1d9bf0', github:'#238636' };
const STATUS_COLORS = { hot:'#ef4444', active:'#f59e0b', emerging:'#06b6d4' };
function getInitials(n) { return n.split(' ').map(w=>w[0]).join('').substring(0,2); }
function getOracle(id) { return ORACLES.find(o=>o.id===id); }
function getShadow(id) { return SHADOWS.find(s=>s.id===id); }
function scoreColor(s) { return s>=80?'#ef4444':s>=60?'#f59e0b':'#06b6d4'; }

document.addEventListener('DOMContentLoaded', () => {
  ORACLES.forEach(o => state.selectedOracles.add(o.id));
  initParticles(); renderOraclePanel(); initGraph(); updateGraph(); showRankingPanel(); updateStats();
});

// === PARTICLES ===
function initParticles() {
  const c=document.getElementById('particle-canvas'), ctx=c.getContext('2d'); let pts=[];
  function resize(){c.width=window.innerWidth;c.height=window.innerHeight;} resize(); window.addEventListener('resize',resize);
  for(let i=0;i<80;i++) pts.push({x:Math.random()*c.width,y:Math.random()*c.height,vx:(Math.random()-0.5)*0.3,vy:(Math.random()-0.5)*0.3,r:Math.random()*1.5+0.5});
  (function draw(){
    ctx.clearRect(0,0,c.width,c.height);
    pts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>c.width)p.vx*=-1;if(p.y<0||p.y>c.height)p.vy*=-1;});
    for(let i=0;i<pts.length;i++) for(let j=i+1;j<pts.length;j++){const d=Math.hypot(pts[i].x-pts[j].x,pts[i].y-pts[j].y);if(d<150){ctx.beginPath();ctx.moveTo(pts[i].x,pts[i].y);ctx.lineTo(pts[j].x,pts[j].y);ctx.strokeStyle=`rgba(124,58,237,${0.06*(1-d/150)})`;ctx.stroke();}}
    pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(124,58,237,0.25)';ctx.fill();});
    requestAnimationFrame(draw);
  })();
}

// === ORACLE PANEL ===
function renderOraclePanel() {
  document.getElementById('oracle-list').innerHTML = ORACLES.map(o=>`
    <div class="oracle-card ${state.selectedOracles.has(o.id)?'selected':''}" id="oc-${o.id}" onclick="toggleOracle('${o.id}')">
      <div class="oracle-avatar">${getInitials(o.name)}</div>
      <div class="oracle-info"><div class="oracle-name">${o.name}</div><div class="oracle-fund">${o.fund}</div>
        <div class="oracle-meta">${o.focus.map(f=>`<span class="tag">${f}</span>`).join('')}</div></div>
      <span class="tier-badge">${o.tier}</span></div>`).join('');
}
function toggleOracle(id){if(state.selectedOracles.has(id))state.selectedOracles.delete(id);else state.selectedOracles.add(id);document.getElementById('oc-'+id).classList.toggle('selected');updateGraph();showRankingPanel();updateStats();}
function selectAllOracles(){ORACLES.forEach(o=>state.selectedOracles.add(o.id));renderOraclePanel();updateGraph();showRankingPanel();updateStats();}
function clearAllOracles(){state.selectedOracles.clear();renderOraclePanel();updateGraph();showRankingPanel();updateStats();}
function updateStats(){const f=getFilteredData();document.getElementById('stat-oracles').textContent=state.selectedOracles.size;document.getElementById('stat-shadows').textContent=f.shadowIds.size;document.getElementById('stat-signals').textContent=f.links.length;}

// === FILTERED DATA ===
function getFilteredData(){
  const links=SIGNALS.filter(s=>state.selectedOracles.has(s.oracle_id));
  const shadowIds=new Set(links.map(l=>l.shadow_id));
  const oracleIds=new Set(links.map(l=>l.oracle_id));
  const nodes=[];
  oracleIds.forEach(id=>{const o=getOracle(id);if(o)nodes.push({id:o.id,name:o.name,type:'oracle',radius:24,fund:o.fund});});
  shadowIds.forEach(id=>{const s=getShadow(id);if(s)nodes.push({id:s.id,name:s.name,type:'shadow',radius:10+s.composite_score/10,score:s.composite_score,status:s.status,domain:s.domain});});
  return {nodes,links:links.map(l=>({source:l.oracle_id,target:l.shadow_id,channel:l.channel,strength:l.strength,signal_type:l.signal_type})),shadowIds};
}

// === D3 GRAPH ===
function initGraph(){
  const container=document.getElementById('graph-container');
  const w=container.clientWidth,h=container.clientHeight;
  const svg=d3.select('#graph-svg').attr('viewBox',[0,0,w,h]);
  const defs=svg.append('defs');
  const filt=defs.append('filter').attr('id','glow').attr('x','-50%').attr('y','-50%').attr('width','200%').attr('height','200%');
  filt.append('feGaussianBlur').attr('stdDeviation','4').attr('result','blur');
  filt.append('feMerge').selectAll('feMergeNode').data(['blur','SourceGraphic']).join('feMergeNode').attr('in',d=>d);
  const og=defs.append('radialGradient').attr('id','oracleGrad');
  og.append('stop').attr('offset','0%').attr('stop-color','#9f67ff');
  og.append('stop').attr('offset','100%').attr('stop-color','#5b21b6');
  state.zoom=d3.zoom().scaleExtent([0.2,4]).on('zoom',e=>state.g.attr('transform',e.transform));
  svg.call(state.zoom);
  state.g=svg.append('g'); state.svg=svg;
  window.addEventListener('resize',()=>{const w2=container.clientWidth,h2=container.clientHeight;svg.attr('viewBox',[0,0,w2,h2]);if(state.simulation)state.simulation.force('center',d3.forceCenter(w2/2,h2/2)).alpha(0.3).restart();});
}

function updateGraph(){
  const container=document.getElementById('graph-container');
  const w=container.clientWidth,h=container.clientHeight;
  const {nodes,links}=getFilteredData();
  const g=state.g;
  if(state.simulation)state.simulation.stop();

  const link=g.selectAll('.link-line').data(links,d=>(d.source.id||d.source)+'-'+(d.target.id||d.target)+'-'+d.channel);
  link.exit().transition().duration(300).attr('stroke-opacity',0).remove();
  const linkEnter=link.enter().append('line').attr('class','link-line').attr('stroke',d=>CHANNEL_COLORS[d.channel]||'#555').attr('stroke-width',d=>1+d.strength*3).attr('stroke-opacity',0).attr('stroke-dasharray','4,3');
  linkEnter.transition().duration(600).attr('stroke-opacity',d=>0.25+d.strength*0.35);
  const linkAll=linkEnter.merge(link);
  linkAll.style('animation','dash-flow 3s linear infinite');

  const node=g.selectAll('.node-g').data(nodes,d=>d.id);
  node.exit().transition().duration(300).attr('opacity',0).remove();
  const ne=node.enter().append('g').attr('class','node-g').attr('opacity',0).style('cursor','pointer')
    .on('click',(e,d)=>{if(d.type==='shadow')showShadowDetail(d.id);})
    .on('mouseenter',(e,d)=>showTooltip(e,d)).on('mouseleave',hideTooltip)
    .call(d3.drag().on('start',(e,d)=>{if(!e.active)state.simulation.alphaTarget(0.3).restart();d.fx=d.x;d.fy=d.y;}).on('drag',(e,d)=>{d.fx=e.x;d.fy=e.y;}).on('end',(e,d)=>{if(!e.active)state.simulation.alphaTarget(0);d.fx=null;d.fy=null;}));

  ne.append('circle').attr('class','node-circle').attr('r',d=>d.radius)
    .attr('fill',d=>d.type==='oracle'?'url(#oracleGrad)':scoreColor(d.score))
    .attr('fill-opacity',d=>d.type==='oracle'?1:0.75)
    .attr('stroke',d=>d.type==='oracle'?'#9f67ff':scoreColor(d.score))
    .attr('stroke-width',d=>d.type==='oracle'?2:1).attr('stroke-opacity',0.5)
    .attr('filter',d=>d.type==='oracle'?'url(#glow)':null);
  ne.append('text').attr('class',d=>'node-label'+(d.type==='oracle'?' oracle-label':'')).attr('dy',d=>d.radius+14).text(d=>d.name);
  ne.filter(d=>d.type==='oracle').append('text').attr('text-anchor','middle').attr('dominant-baseline','central').attr('fill','#fff').attr('font-size','10px').attr('font-weight','700').attr('pointer-events','none').text(d=>getInitials(d.name));
  ne.filter(d=>d.type==='shadow').append('text').attr('text-anchor','middle').attr('dominant-baseline','central').attr('fill','#fff').attr('font-size','8px').attr('font-weight','600').attr('font-family',"'JetBrains Mono',monospace").attr('pointer-events','none').text(d=>Math.round(d.score));
  ne.transition().duration(600).delay((d,i)=>i*30).attr('opacity',1);
  const nodeAll=ne.merge(node);

  state.simulation=d3.forceSimulation(nodes)
    .force('link',d3.forceLink(links).id(d=>d.id).distance(130))
    .force('charge',d3.forceManyBody().strength(-350))
    .force('center',d3.forceCenter(w/2,h/2))
    .force('collision',d3.forceCollide().radius(d=>d.radius+15))
    .force('x',d3.forceX(w/2).strength(0.05)).force('y',d3.forceY(h/2).strength(0.05))
    .on('tick',()=>{linkAll.attr('x1',d=>d.source.x).attr('y1',d=>d.source.y).attr('x2',d=>d.target.x).attr('y2',d=>d.target.y);nodeAll.attr('transform',d=>`translate(${d.x},${d.y})`);});
}

function showTooltip(e,d){const tt=document.getElementById('graph-tooltip');document.getElementById('tooltip-name').textContent=d.name;document.getElementById('tooltip-sub').textContent=d.type==='oracle'?d.fund:d.domain;document.getElementById('tooltip-score').textContent=d.type==='shadow'?`Score: ${d.score}`:'';tt.classList.add('visible');const rect=document.getElementById('graph-container').getBoundingClientRect();tt.style.left=(e.pageX-rect.left+15)+'px';tt.style.top=(e.pageY-rect.top-10)+'px';}
function hideTooltip(){document.getElementById('graph-tooltip').classList.remove('visible');}
function graphZoomIn(){state.svg.transition().duration(300).call(state.zoom.scaleBy,1.4);}
function graphZoomOut(){state.svg.transition().duration(300).call(state.zoom.scaleBy,0.7);}
function graphZoomFit(){state.svg.transition().duration(500).call(state.zoom.transform,d3.zoomIdentity);}

// === SHADOW RANKING PANEL ===
function showRankingPanel(){
  state.panelMode='ranking'; state.selectedShadow=null;
  document.getElementById('main-content').classList.add('detail-open');
  const {shadowIds}=getFilteredData();
  const ranked=SHADOWS.filter(s=>shadowIds.has(s.id)).sort((a,b)=>b.composite_score-a.composite_score);
  document.getElementById('shadow-panel').innerHTML=`
    <div class="ranking-panel">
      <div class="ranking-header"><div class="panel-title">◈ Shadow Ranking</div></div>
      ${ranked.map((s,i)=>`
        <div class="ranking-item" onclick="showShadowDetail('${s.id}')">
          <span class="ranking-rank ${i<3?'top3':''}">${i+1}</span>
          <div class="ranking-avatar" style="background:linear-gradient(135deg,${scoreColor(s.composite_score)},${STATUS_COLORS[s.status]})">${getInitials(s.name)}</div>
          <div class="ranking-info"><div class="ranking-name">${s.name}</div><div class="ranking-domain">${s.domain} · ${s.location}</div></div>
          <div style="text-align:right"><div class="ranking-score" style="color:${scoreColor(s.composite_score)}">${s.composite_score}</div>
            <div class="ranking-bar"><div class="ranking-bar-fill" style="width:${s.composite_score}%"></div></div></div>
        </div>`).join('')}
      ${ranked.length===0?'<div style="text-align:center;color:var(--text-muted);padding:40px">Select oracles to reveal shadows</div>':''}
    </div>`;
}

// === SHADOW DETAIL ===
function showShadowDetail(id){
  const s=getShadow(id); if(!s) return;
  state.selectedShadow=id; state.panelMode='detail';
  document.getElementById('main-content').classList.add('detail-open');
  const sigs=SIGNALS.filter(sig=>sig.shadow_id===id && state.selectedOracles.has(sig.oracle_id));
  const posts=SHADOW_POSTS.filter(p=>p.shadow_id===id);
  const circ=2*Math.PI*45, offset=circ-(circ*s.composite_score/100);
  const nameEnc=encodeURIComponent(s.name);

  document.getElementById('shadow-panel').innerHTML=`
    <div class="shadow-detail">
      <button class="detail-close" onclick="showRankingPanel()">← Back</button>
      <div class="detail-header">
        <div class="shadow-avatar-lg" style="background:linear-gradient(135deg,${scoreColor(s.composite_score)},${STATUS_COLORS[s.status]})">${getInitials(s.name)}</div>
        <div class="shadow-name">${s.name}</div>
        <div class="shadow-bio">${s.bio}</div>
        <div class="shadow-badges">
          <span class="badge badge-domain">${s.domain}</span>
          <span class="badge badge-location">${s.location}</span>
          <span class="badge badge-status ${s.status}">${s.status}</span>
        </div>
      </div>

      <div class="score-section">
        <div class="section-title">Composite Signal Score</div>
        <div class="composite-score"><div class="score-ring-container">
          <svg viewBox="0 0 100 100" width="110" height="110">
            <circle cx="50" cy="50" r="45" class="score-ring-bg" fill="none" stroke-width="5"/>
            <circle cx="50" cy="50" r="45" fill="none" stroke="url(#scoreGrad)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" transform="rotate(-90 50 50)"/>
            <defs><linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#06b6d4"/></linearGradient></defs>
          </svg>
          <div class="score-value"><span class="score-number" style="background:linear-gradient(135deg,#7c3aed,#06b6d4);-webkit-background-clip:text;-webkit-text-fill-color:transparent">${s.composite_score}</span><span class="score-label">Score</span></div>
        </div></div>
        <div class="section-title">Channel Breakdown</div>
        <div class="channel-scores">
          ${channelBar('twitter','𝕏',s.twitter_score)}
          ${channelBar('github','⌥',s.github_score)}
        </div>
      </div>

      <div class="search-links">
        <div class="section-title">Investigate Shadow</div>
        <div class="search-grid">
          <a class="search-link" href="https://github.com/${s.handle_github}" target="_blank"><span class="search-link-icon">⌥</span><span class="search-link-label">GitHub Profile</span></a>
          <a class="search-link" href="https://www.linkedin.com/search/results/all/?keywords=${nameEnc}" target="_blank"><span class="search-link-icon">in</span><span class="search-link-label">LinkedIn Search</span></a>
          <a class="search-link" href="https://patents.google.com/?q=${nameEnc}" target="_blank"><span class="search-link-icon">📜</span><span class="search-link-label">Patents Search</span></a>
          <a class="search-link" href="https://viewdns.info/reversewhois/?q=${nameEnc}" target="_blank"><span class="search-link-icon">🌐</span><span class="search-link-label">Domains Owned</span></a>
        </div>
      </div>

      <div class="posts-section">
        <div class="section-title">Posts Driving Score (${posts.length})</div>
        ${posts.map(p=>`<div class="shadow-post">
          <div class="post-text">"${p.text}"</div>
          <div class="post-meta">
            <span class="post-stat">♥ ${p.likes.toLocaleString()}</span>
            <span class="post-stat">⟲ ${p.reposts.toLocaleString()}</span>
            <span class="post-stat">${p.date}</span>
          </div></div>`).join('')}
      </div>

      <div class="signals-section">
        <div class="section-title">Oracle Signals (${sigs.length})</div>
        ${sigs.sort((a,b)=>b.strength-a.strength).map(sig=>{
          const oracle=getOracle(sig.oracle_id);
          return `<div class="signal-evidence">
            <div class="signal-ev-header">
              <span class="signal-ev-channel ${sig.channel}">${sig.channel}</span>
              <span class="signal-ev-type">${sig.signal_type}</span>
              <span class="signal-ev-oracle">via ${oracle?oracle.name:sig.oracle_id}</span>
            </div>
            <div class="signal-ev-text">${sig.evidence}</div>
            ${sig.following_since?`<div class="following-since">Following since <span class="since-date">${sig.following_since}</span></div>`:''}
            <div class="signal-ev-strength">
              <div class="strength-bar-track"><div class="strength-bar-fill" style="width:${sig.strength*100}%"></div></div>
              <span class="strength-val">${(sig.strength*100).toFixed(0)}%</span>
            </div></div>`;}).join('')}
      </div>
    </div>`;
}

function channelBar(ch,icon,score){
  return `<div class="channel-row"><div class="channel-icon ${ch}">${icon}</div><span class="channel-name">${ch.charAt(0).toUpperCase()+ch.slice(1)}</span><div class="channel-bar-track"><div class="channel-bar-fill ${ch}" style="width:${score}%"></div></div><span class="channel-score-val">${score}</span></div>`;
}
