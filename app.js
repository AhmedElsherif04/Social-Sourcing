// PENUMBRA — App Logic (Professional Edition)
const state = { selectedOracles: new Set(), selectedShadow: null, simulation: null, svg: null, g: null, zoom: null, activeFilter: 'all' };
const CH_COLORS = { twitter:'#1d9bf0', github:'#3fb950' };
const STATUS_COLORS = { hot:'#ef4444', active:'#eab308', emerging:'#22d3ee' };
const AVATAR_COLORS = ['#6366f1','#8b5cf6','#a855f7','#ec4899','#f43f5e','#f97316','#eab308','#22c55e','#14b8a6','#06b6d4'];

function initials(n){return n.split(' ').map(w=>w[0]).join('').substring(0,2);}
function getOracle(id){return ORACLES.find(o=>o.id===id);}
function getShadow(id){return SHADOWS.find(s=>s.id===id);}
function avatarColor(name){let h=0;for(let i=0;i<name.length;i++)h=name.charCodeAt(i)+((h<<5)-h);return AVATAR_COLORS[Math.abs(h)%AVATAR_COLORS.length];}

// Convergence: how many selected oracles follow/engage this shadow
function getConvergence(shadowId){
  const oracles=new Set(SIGNALS.filter(s=>s.shadow_id===shadowId&&state.selectedOracles.has(s.oracle_id)).map(s=>s.oracle_id));
  return oracles.size;
}

document.addEventListener('DOMContentLoaded',()=>{
  ORACLES.forEach(o=>state.selectedOracles.add(o.id));
  initParticles(); renderOraclePanel(); initGraph(); updateGraph(); showRankingPanel(); updateStats();
});

// === PARTICLES (subtle) ===
function initParticles(){
  const c=document.getElementById('particle-canvas'),ctx=c.getContext('2d');let pts=[];
  function resize(){c.width=window.innerWidth;c.height=window.innerHeight;} resize();window.addEventListener('resize',resize);
  for(let i=0;i<50;i++) pts.push({x:Math.random()*c.width,y:Math.random()*c.height,vx:(Math.random()-0.5)*0.15,vy:(Math.random()-0.5)*0.15,r:Math.random()+0.5});
  (function draw(){
    ctx.clearRect(0,0,c.width,c.height);
    pts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>c.width)p.vx*=-1;if(p.y<0||p.y>c.height)p.vy*=-1;});
    for(let i=0;i<pts.length;i++) for(let j=i+1;j<pts.length;j++){const d=Math.hypot(pts[i].x-pts[j].x,pts[i].y-pts[j].y);if(d<120){ctx.beginPath();ctx.moveTo(pts[i].x,pts[i].y);ctx.lineTo(pts[j].x,pts[j].y);ctx.strokeStyle=`rgba(139,92,246,${0.04*(1-d/120)})`;ctx.stroke();}}
    pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(139,92,246,0.15)';ctx.fill();});
    requestAnimationFrame(draw);
  })();
}

// === ORACLES ===
function renderOraclePanel(){
  document.getElementById('oracle-list').innerHTML=ORACLES.map(o=>{
    const conns=SIGNALS.filter(s=>s.oracle_id===o.id).length;
    return `<div class="oracle-card ${state.selectedOracles.has(o.id)?'selected':''}" id="oc-${o.id}" onclick="toggleOracle('${o.id}')">
      <div class="oracle-avatar" style="background:${avatarColor(o.name)}">${initials(o.name)}</div>
      <div class="oracle-info"><div class="oracle-name">${o.name}</div><div class="oracle-fund">${o.fund}</div>
        <div class="oracle-meta">${o.focus.map(f=>`<span class="tag">${f}</span>`).join('')}</div></div>
      <span class="oracle-connections" title="Connections">${conns}</span></div>`;
  }).join('');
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
  oracleIds.forEach(id=>{const o=getOracle(id);if(o)nodes.push({id:o.id,name:o.name,type:'oracle',radius:22,fund:o.fund});});
  shadowIds.forEach(id=>{const s=getShadow(id);if(s){const conv=getConvergence(id);nodes.push({id:s.id,name:s.name,type:'shadow',radius:8+conv*4+s.composite_score/15,score:s.composite_score,status:s.status,domain:s.domain,convergence:conv});}});
  return {nodes,links:links.map(l=>({source:l.oracle_id,target:l.shadow_id,channel:l.channel,strength:l.strength})),shadowIds};
}

// === D3 GRAPH ===
function initGraph(){
  const container=document.getElementById('graph-container');
  const w=container.clientWidth,h=container.clientHeight;
  const svg=d3.select('#graph-svg').attr('viewBox',[0,0,w,h]);
  const defs=svg.append('defs');
  const filt=defs.append('filter').attr('id','glow').attr('x','-40%').attr('y','-40%').attr('width','180%').attr('height','180%');
  filt.append('feGaussianBlur').attr('stdDeviation','3').attr('result','blur');
  filt.append('feMerge').selectAll('feMergeNode').data(['blur','SourceGraphic']).join('feMergeNode').attr('in',d=>d);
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
  link.exit().transition().duration(200).attr('stroke-opacity',0).remove();
  const le=link.enter().append('line').attr('class','link-line')
    .attr('stroke',d=>CH_COLORS[d.channel]||'#555')
    .attr('stroke-width',d=>0.8+d.strength*2)
    .attr('stroke-opacity',0);
  le.transition().duration(400).attr('stroke-opacity',d=>0.15+d.strength*0.25);
  const linkAll=le.merge(link);

  const node=g.selectAll('.node-g').data(nodes,d=>d.id);
  node.exit().transition().duration(200).attr('opacity',0).remove();
  const ne=node.enter().append('g').attr('class','node-g').attr('opacity',0).style('cursor','pointer')
    .on('click',(e,d)=>{if(d.type==='shadow')showShadowDetail(d.id);})
    .on('mouseenter',(e,d)=>showTooltip(e,d)).on('mouseleave',hideTooltip)
    .call(d3.drag().on('start',(e,d)=>{if(!e.active)state.simulation.alphaTarget(0.3).restart();d.fx=d.x;d.fy=d.y;}).on('drag',(e,d)=>{d.fx=e.x;d.fy=e.y;}).on('end',(e,d)=>{if(!e.active)state.simulation.alphaTarget(0);d.fx=null;d.fy=null;}));

  ne.append('circle').attr('class','node-circle').attr('r',d=>d.radius)
    .attr('fill',d=>d.type==='oracle'?'#8b5cf6':avatarColor(d.name))
    .attr('fill-opacity',d=>d.type==='oracle'?0.9:0.7)
    .attr('stroke',d=>d.type==='oracle'?'#a78bfa':'transparent')
    .attr('stroke-width',d=>d.type==='oracle'?1.5:0)
    .attr('filter',d=>d.type==='oracle'?'url(#glow)':null);

  ne.append('text').attr('class',d=>'node-label'+(d.type==='oracle'?' oracle-label':''))
    .attr('dy',d=>d.radius+12).text(d=>d.name);
  ne.filter(d=>d.type==='oracle').append('text').attr('text-anchor','middle').attr('dominant-baseline','central')
    .attr('fill','#fff').attr('font-size','9px').attr('font-weight','600').attr('pointer-events','none').text(d=>initials(d.name));
  ne.filter(d=>d.type==='shadow').append('text').attr('text-anchor','middle').attr('dominant-baseline','central')
    .attr('fill','#fff').attr('font-size','7px').attr('font-weight','500').attr('font-family',"'JetBrains Mono',monospace").attr('pointer-events','none').text(d=>d.score);

  ne.transition().duration(400).delay((d,i)=>i*20).attr('opacity',1);
  const nodeAll=ne.merge(node);

  state.simulation=d3.forceSimulation(nodes)
    .force('link',d3.forceLink(links).id(d=>d.id).distance(120))
    .force('charge',d3.forceManyBody().strength(-300))
    .force('center',d3.forceCenter(w/2,h/2))
    .force('collision',d3.forceCollide().radius(d=>d.radius+10))
    .force('x',d3.forceX(w/2).strength(0.04)).force('y',d3.forceY(h/2).strength(0.04))
    .on('tick',()=>{linkAll.attr('x1',d=>d.source.x).attr('y1',d=>d.source.y).attr('x2',d=>d.target.x).attr('y2',d=>d.target.y);nodeAll.attr('transform',d=>`translate(${d.x},${d.y})`);});
}

function showTooltip(e,d){const tt=document.getElementById('graph-tooltip');document.getElementById('tooltip-name').textContent=d.name;document.getElementById('tooltip-sub').textContent=d.type==='oracle'?d.fund:(d.domain+' · '+d.status);document.getElementById('tooltip-score').textContent=d.type==='shadow'?`Score ${d.score} · ${d.convergence} oracles watching`:'';tt.classList.add('visible');const r=document.getElementById('graph-container').getBoundingClientRect();tt.style.left=(e.pageX-r.left+12)+'px';tt.style.top=(e.pageY-r.top-8)+'px';}
function hideTooltip(){document.getElementById('graph-tooltip').classList.remove('visible');}
function graphZoomIn(){state.svg.transition().duration(300).call(state.zoom.scaleBy,1.4);}
function graphZoomOut(){state.svg.transition().duration(300).call(state.zoom.scaleBy,0.7);}
function graphZoomFit(){state.svg.transition().duration(400).call(state.zoom.transform,d3.zoomIdentity);}

// === RANKING PANEL ===
function showRankingPanel(){
  state.panelMode='ranking'; state.selectedShadow=null;
  document.getElementById('main-content').classList.add('detail-open');
  const {shadowIds}=getFilteredData();
  let ranked=SHADOWS.filter(s=>shadowIds.has(s.id));
  // Get unique domains
  const domains=[...new Set(ranked.map(s=>s.domain))].sort();

  // Apply filter
  if(state.activeFilter!=='all') ranked=ranked.filter(s=>s.status===state.activeFilter||s.domain===state.activeFilter);
  ranked.sort((a,b)=>b.composite_score-a.composite_score);

  document.getElementById('shadow-panel').innerHTML=`
    <div class="ranking-panel">
      <div class="ranking-header"><div class="panel-title">Shadow Ranking</div></div>
      <div class="ranking-filters">
        <button class="filter-btn ${state.activeFilter==='all'?'active':''}" onclick="setFilter('all')">All</button>
        <button class="filter-btn ${state.activeFilter==='hot'?'active':''}" onclick="setFilter('hot')">Hot</button>
        <button class="filter-btn ${state.activeFilter==='active'?'active':''}" onclick="setFilter('active')">Active</button>
        <button class="filter-btn ${state.activeFilter==='emerging'?'active':''}" onclick="setFilter('emerging')">Emerging</button>
      </div>
      <div class="ranking-list">
        ${ranked.map((s,i)=>{const conv=getConvergence(s.id);return `
          <div class="ranking-item" onclick="showShadowDetail('${s.id}')">
            <span class="ranking-rank ${i<3?'top3':''}">${i+1}</span>
            <div class="ranking-avatar" style="background:${avatarColor(s.name)}">${initials(s.name)}</div>
            <div class="ranking-info">
              <div class="ranking-name">${s.name}</div>
              <div class="ranking-domain">${s.domain} · ${s.location}</div>
              ${conv>=2?`<span class="convergence-badge">${conv} oracles</span>`:''}
            </div>
            <div class="ranking-right">
              <div class="ranking-score" style="color:${STATUS_COLORS[s.status]}">${s.composite_score}</div>
              <div class="ranking-bar"><div class="ranking-bar-fill" style="width:${s.composite_score}%"></div></div>
            </div>
          </div>`;}).join('')}
        ${ranked.length===0?'<div style="text-align:center;color:var(--text-tertiary);padding:40px;font-size:12px">Select oracles to discover shadows</div>':''}
      </div>
    </div>`;
}

function setFilter(f){state.activeFilter=f;showRankingPanel();}

// === SHADOW DETAIL ===
function showShadowDetail(id){
  const s=getShadow(id); if(!s) return;
  state.selectedShadow=id;
  document.getElementById('main-content').classList.add('detail-open');
  const sigs=SIGNALS.filter(sig=>sig.shadow_id===id&&state.selectedOracles.has(sig.oracle_id));
  const posts=(typeof SHADOW_POSTS!=='undefined')?SHADOW_POSTS.filter(p=>p.shadow_id===id):[];
  const conv=getConvergence(id);
  const nameEnc=encodeURIComponent(s.name);

  document.getElementById('shadow-panel').innerHTML=`
    <div class="shadow-detail">
      <button class="detail-back" onclick="showRankingPanel()">← Back to ranking</button>
      <div class="detail-header">
        <div class="detail-top">
          <div class="shadow-avatar-lg" style="background:${avatarColor(s.name)}">${initials(s.name)}</div>
          <div class="detail-title">
            <div class="shadow-name">${s.name}</div>
            <div class="shadow-handle">${s.handle_twitter}</div>
          </div>
        </div>
        <div class="shadow-bio">${s.bio}</div>
        <div class="shadow-badges">
          <span class="badge badge-domain">${s.domain}</span>
          <span class="badge badge-location">${s.location}</span>
          <span class="badge badge-status ${s.status}">${s.status}</span>
        </div>
      </div>

      <div class="section-title">Signal Overview</div>
      <div class="score-overview">
        <div class="score-card"><div class="score-card-value">${s.composite_score}</div><div class="score-card-label">Score</div></div>
        <div class="score-card"><div class="score-card-value">${conv}</div><div class="score-card-label">Oracles</div></div>
        <div class="score-card"><div class="score-card-value">${sigs.length}</div><div class="score-card-label">Signals</div></div>
      </div>
      ${conv>=2?`<div class="convergence-detail">Multi-oracle convergence detected — ${conv} oracles independently tracking this shadow</div>`:''}

      <div class="section-title">Channels</div>
      <div class="channel-scores">
        <div class="channel-row"><span class="channel-icon twitter">𝕏</span><span class="channel-name">Twitter</span><div class="channel-bar-track"><div class="channel-bar-fill twitter" style="width:${s.twitter_score}%"></div></div><span class="channel-score-val">${s.twitter_score}</span></div>
        <div class="channel-row"><span class="channel-icon github">G</span><span class="channel-name">GitHub</span><div class="channel-bar-track"><div class="channel-bar-fill github" style="width:${s.github_score}%"></div></div><span class="channel-score-val">${s.github_score}</span></div>
      </div>

      <div class="section-title">Investigate</div>
      <div class="search-grid">
        <a class="search-link" href="https://github.com/${s.handle_github}" target="_blank"><span class="search-link-icon">G</span>GitHub</a>
        <a class="search-link" href="https://www.linkedin.com/search/results/all/?keywords=${nameEnc}" target="_blank"><span class="search-link-icon">in</span>LinkedIn</a>
        <a class="search-link" href="https://patents.google.com/?q=${nameEnc}" target="_blank"><span class="search-link-icon">P</span>Patents</a>
        <a class="search-link" href="https://viewdns.info/reversewhois/?q=${nameEnc}" target="_blank"><span class="search-link-icon">D</span>Domains</a>
      </div>

      ${posts.length?`<div class="section-title">Posts Driving Score (${posts.length})</div>
      ${posts.map(p=>`<div class="shadow-post"><div class="post-text">"${p.text}"</div><div class="post-meta"><span class="post-stat">♥ ${p.likes.toLocaleString()}</span><span class="post-stat">↻ ${p.reposts.toLocaleString()}</span><span class="post-stat">${p.date}</span></div></div>`).join('')}`:''}

      <div class="section-title">Oracle Signals (${sigs.length})</div>
      ${sigs.sort((a,b)=>b.strength-a.strength).map(sig=>{const o=getOracle(sig.oracle_id);return `<div class="signal-evidence">
        <div class="signal-ev-header"><span class="signal-ev-channel ${sig.channel}">${sig.channel}</span><span class="signal-ev-type">${sig.signal_type}</span><span class="signal-ev-oracle">${o?o.name:''}</span></div>
        <div class="signal-ev-text">${sig.evidence}</div>
        ${sig.following_since?`<div class="following-since">Following since <span class="since-date">${sig.following_since}</span></div>`:''}
        <div class="signal-ev-strength"><div class="strength-bar-track"><div class="strength-bar-fill" style="width:${sig.strength*100}%"></div></div><span class="strength-val">${(sig.strength*100).toFixed(0)}%</span></div>
      </div>`;}).join('')}
    </div>`;
}
