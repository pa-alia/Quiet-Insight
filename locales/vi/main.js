// Quiet Insight 1.8.5  |  Myriad Fates, mod API v1
// Display helpers and ingredient tracking. Optional prepaid deliveries, herbs, tending and stipends.
(() => {
'use strict';
const ID = 'quiet_insight';
const ROW = 'Tới cảnh giới mới';
let tt, mod, live = false;
const errors = new Set();
function safe(key, body, otherwise) {
  try { return body(); }
  catch (err) {
    if (!errors.has(key)) {
      errors.add(key);
      mod?.log?.('Quiet Insight · Không dùng được [' + key + ']. ' + String(err?.message || err).slice(0,135));
    }
    return otherwise;
  }
}
function read(fn) {
  if (!live || !tt.state().run || tt.state().run.ketThuc) return;
  return tt.game.read(ctx => fn(ctx, tt.core.index));
}
const rounded = (v,d=2) => String(Number(v.toFixed(d))).replace('.',',');
const times = n => '×' + rounded(n,3);
function duration(y) {
  if (!(y >= 0 && Number.isFinite(y))) return '—';
  const m = Math.ceil(y * 12 - 1e-7);
  if (m < 12) return m + ' tháng';
  if (m > 1200) return rounded(m / 12, 1) + ' năm';
  return Math.floor(m / 12) + ' năm' + (m % 12 ? ' ' + m % 12 + ' tháng' : '');
}

// Use a fixed benchmark (ordinary site, moderate qi), never the best site
// in the world. The same site can change as the player's realm changes.
function caveStars(factor) {
  if (!(factor > 0)) return 0;
  return 1 + [0.85,1,1.15,1.4].filter(t=>factor+1e-9 >= t).length;
}
let gardens=false, timedPreview=false;
const growthBonus=stars=>stars===5?25:stars===4?10:0;
function ownedCave(ctx,slot,lib) {
  if (typeof lib.dongPhuTai==='function') return lib.dongPhuTai(ctx,slot);
  const place=ctx?.run?.noiChon?.[slot];
  return place?.chuNhan==='nguoi_choi' ? place.dongPhu : undefined;
}

// Geographic spring grades belong to the original map, never to the faction
// currently occupying a slot. No grade, owner or multiplier goes into a save.
const qiSpringNames=['','I','II','III','IV','V'];
const qiSpringFloors=[0,0.70,0.85,1.00,1.25,1.50];
const qiSpringWorlds=new WeakMap();
const qiSpringBand=24; // world units per grade lost away from a source
const qiSpringCell=4*qiSpringBand;
let qiSpringsOn=false;

function qiSpringSource(world,point){
  const place=world.diaDanhById.get(point.dia_danh);
  if(!place)return 0;
  switch(place.loai){
    case 'thon':return 1;
    case 'tran':case 'quan_ai':return 2;
    case 'thanh':
      if(place.cap==='fort'||place.cap==='town')return 2;
      return world.majorCities?.has(point.id)?4:3;
    case 'kinh_do':return 5;
    case 'tong_mon':
      return place.tang==='dai_tong_mon'?5:place.tang==='tong_mon'?4:place.tang==='mon_phai'?3:0;
    default:return 0;
  }
}

// Hand-placed wilderness landmarks on the original 0.3.6g map. The game
// derives world.id from the complete slot layout. Other maps opt out, even
// if they reuse these landmark IDs. Ownership, defeats and raids never move
// a spring, and the names displayed by the game can change with the locale.
const qiRemoteMountains=new Map([
  ['hoang:19',5],  // Qilang Ridge
  ['hoang:60',5],  // Hanlang Mountain
  ['hoang:809',5], // She Valley
  ['hoang:71',4],  // Wan Valley
  ['hoang:268',4], // Youchan Gorge
  ['hoang:677',4], // Chang Ridge
  ['hoang:689',4], // Youlang Ridge
  ['hoang:857',4]  // Moquan Gorge
]);
function qiRemoteGround(world,p){
  return !p.co_dinh&&!p.an&&!p.dao&&!p.ngoaiHai&&!p.haven&&
    world.diaDanhById.get(p.dia_danh)?.hoang_da===true;
}
function qiRemoteSource(world,p){
  if(world.id!=='1678-fkz91w')return 0;
  const grade=qiRemoteMountains.get(p.dia_danh);
  if(!grade||!qiRemoteGround(world,p))return 0;
  const info=world.info(p.id);
  if(!info?.diaHinh?.includes('son_mach')||!(info.capNen>=(grade===5?4.5:3.5)))return 0;
  // At least two ordinary spring bands from any original settlement or sect.
  if(world.slots.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<2*qiSpringBand&&qiSpringSource(world,q)))return 0;
  return grade;
}
function qiExceptionalGrade(world,slot){
  if(world?.id!=='1678-fkz91w'||!world.slotById?.has(slot))return 0;
  const index=qiSpringWorlds.get(world)??qiIndexSprings(world);
  return index.exceptional.get(slot)?.grade??0;
}

function qiIndexSprings(world){
  const grades=new Map(),buckets=new Map(),exceptional=new Map();
  for(const point of world.slots){
    const regular=qiSpringSource(world,point);
    const grade=regular||qiRemoteSource(world,point);
    if(!grade)continue;
    // A village remains grade I even next to a capital. The stronger spring
    // affects surrounding land, not the hierarchy of other named seats.
    grades.set(point.id,grade);
    if(!regular){
      exceptional.set(point.id,{x:point.x,y:point.y,grade});
      continue;
    }
    if(grade===1)continue;
    const {x,y}=point,r=(grade-1)*qiSpringBand,source={x,y,grade};
    for(let a=Math.floor((x-r)/qiSpringCell);a<=Math.floor((x+r)/qiSpringCell);a++){
      for(let b=Math.floor((y-r)/qiSpringCell);b<=Math.floor((y+r)/qiSpringCell);b++){
        const key=a+','+b;
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push(source);
      }
    }
  }
  const index={grades,buckets,exceptional};
  qiSpringWorlds.set(world,index);
  return index;
}
function qiSpringGrade(world,slot){
  const point=world?.slotById?.get(slot);
  if(!point||point.haven||point.ngoaiHai||!world.diaDanhById||!world.slots)return 0;
  const {grades,buckets,exceptional}=qiSpringWorlds.get(world)??qiIndexSprings(world);
  if(grades.has(slot))return grades.get(slot);
  if(!grades.size)return 0;
  const {x,y}=point;
  const key=Math.floor(x/qiSpringCell)+','+Math.floor(y/qiSpringCell);
  let grade=1;
  for(const src of buckets.get(key)??[]){
    const fall=Math.floor(Math.hypot(x-src.x,y-src.y)/qiSpringBand);
    grade=Math.max(grade,src.grade-fall);
  }
  // Only the peak gets the exceptional grade. Nearby wilderness can
  // reach III within 24 units or II within 32. Springs never stack.
  if(grade<3&&exceptional.size&&qiRemoteGround(world,point)){
    for(const src of exceptional.values()){
      const d=Math.hypot(x-src.x,y-src.y);
      grade=Math.max(grade,d<24?3:d<32?2:1);
    }
  }
  grades.set(slot,grade);
  return grade;
}
function qiSpringLabel(ctx,slot){
  if(!qiSpringsOn)return '';
  const grade=qiSpringGrade(ctx.world,slot);
  return grade?(qiExceptionalGrade(ctx.world,slot)?'Linh mạch quý ':'Linh tuyền ')+qiSpringNames[grade]:'';
}
function qiSpringQi(ctx,slot,qi){
  if(!qiSpringsOn||!Number.isFinite(qi?.heSo))return qi;
  const grade=qiSpringGrade(ctx.world,slot),floor=qiSpringFloors[grade];
  if(!grade||qi.heSo>=qiSpringFloors[5])return qi;
  const lib=tt.core.index,tiers=lib.SPIRIT_QI;
  // Keep any extra qi supplied by the character or an active formation.
  // A stronger native site wins. Only the spring contribution is capped.
  const raw=lib.spiritQi(ctx,slot)-lib.playerRankHere(ctx.run.nhanVat);
  const local=tiers[lib.qiTierOf(raw)]?.heSo;
  if(!(local>0&&local<floor))return qi;
  const heSo=Math.min(qiSpringFloors[5],floor+Math.max(0,qi.heSo-local));
  if(!(heSo>qi.heSo))return qi;
  // Native tiers are shared constants. Reuse their translated description
  // without mutating the source or making the game's four-tier table larger.
  const text=tiers[Math.min(grade-1,tiers.length-1)]??qi;
  return {...qi,heSo,ten:text.ten,loi:text.loi};
}
// Spirit qi clouds use the game's own layer, camera, visibility and sense
// radius. Each cell is a display value, never a change to outdoor qi.
let qiTintActive=false,qiTintReady=false;
function qiSetupCloudTint(handle){
  if(!qiSpringsOn||!handle.patchable('map/').some(row=>
      row.path==='map/QiLayer'&&row.names.includes('qiColor')))return;
  handle.patch('map/QiLayer','qiColor',base=>function(gap){
    if(!qiTintActive||!(gap>1))return base.apply(this,arguments);
    // Native blues already saturate at gap +1. Use the extra interval for
    // grade V alone, retaining the original maximum opacity and edge fade.
    const navy=base.call(this,1),weight=Math.min(1,gap-1);
    return [navy[0]+(8-navy[0])*weight,navy[1]+(127-navy[1])*weight,
      navy[2]+(97-navy[2])*weight,navy[3]];
  });
  qiTintReady=true;
}
function qiCloudGrades(world,cols,rows,step){
  const {buckets,exceptional}=qiSpringWorlds.get(world)??qiIndexSprings(world);
  if(!buckets.size&&!exceptional.size)return;
  const levels=new Float32Array(cols*rows);
  // Feather the band boundaries by a single map cell. The summit has a
  // small crown, then the same grade III and II shoulders as the site rules.
  const fade=d=>{
    const u=Math.min(1,Math.max(0,d/step+.5));
    return u*u*(3-2*u);
  };
  for(let row=0;row<rows;row++){
    const y=(row+.5)*step;
    for(let col=0;col<cols;col++){
      const x=(col+.5)*step;
      let grade=1;
      for(const p of buckets.get(Math.floor(x/qiSpringCell)+','+Math.floor(y/qiSpringCell))??[]){
        const distance=Math.hypot(x-p.x,y-p.y);
        if(distance>(p.grade-1)*qiSpringBand+step)continue;
        let local=p.grade;
        for(let n=1;n<p.grade;n++)local-=fade(distance-n*qiSpringBand);
        grade=Math.max(grade,local);
      }
      for(const p of exceptional.values()){
        const dx=x-p.x,dy=y-p.y;
        if(Math.abs(dx)>32+step||Math.abs(dy)>32+step)continue;
        const d=Math.hypot(dx,dy);
        grade=Math.max(grade,1+fade(32-d)+fade(24-d)+(p.grade-3)*fade(11-d));
      }
      levels[row*cols+col]=grade;
    }
  }
  // Respect named seats, including low-grade villages inside a larger
  // source's radius. Keep each actual site's nearest cell true to its grade.
  const best=new Float32Array(levels.length).fill(Infinity);
  for(const p of world.slots){
    if(p.an||p.haven||p.dao||p.ngoaiHai)continue;
    const x=Math.floor(p.x/step),y=Math.floor(p.y/step);
    if(x<0||y<0||x>=cols||y>=rows)continue;
    const at=y*cols+x,d=(p.x-(x+.5)*step)**2+(p.y-(y+.5)*step)**2;
    if(d>=best[at])continue;
    const grade=qiSpringGrade(world,p.id);
    if(grade){levels[at]=grade;best[at]=d}
  }
  return levels;
}
function qiCloudView(layer,rank,cache){
  const {world,grid,cols,rows}=layer;
  if(!world?.slots||!world.slotById||!world.diaDanhById||!Number.isFinite(rank)||
     !(grid instanceof Float32Array)||grid.length!==cols*rows)return;
  if(cache.base!==grid||cache.world!==world){
    const step=tt.src?.['map/QiLayer']?.CELL??(layer.root?.width/cols);
    if(!Number.isFinite(step)||!(step>0&&step<=12))return;
    const [w,h]=world.data.meta.kich_thuoc;
    if(Math.ceil(w/step)!==cols||Math.ceil(h/step)!==rows)return;
    const grades=qiCloudGrades(world,cols,rows,step);
    Object.assign(cache,{base:grid,world,grades,rank:null,view:grades?new Float32Array(grid.length):null});
  }
  if(!cache.grades)return;
  if(cache.rank!==rank){
    // The four native colour centres are -2, -1, 0 and +1 relative to
    // the player. A stronger terrain value always wins up to native blue.
    for(let j=0;j<grid.length;j++){
      cache.view[j]=Math.max(Math.min(grid[j],rank+1),rank+cache.grades[j]-3);
    }
    cache.rank=rank;
  }
  return cache.view;
}
const qiPaintedLayers=new WeakSet();
function qiConnectClouds(map){
  const layer=map?.qi;
  if(!qiSpringsOn||!layer||qiPaintedLayers.has(layer)||
     typeof layer.setup!=='function'||typeof layer.redraw!=='function'||typeof layer.update!=='function')return;
  const original=layer.redraw,cache={};
  layer.redraw=function(x,y,radius,rank){
    if(!this.grid)this.setup();
    const view=safe('mây linh khí',()=>qiCloudView(this,rank,cache));
    if(!view)return original.apply(this,arguments);
    const prior=this.grid,tint=qiTintActive;
    try{
      this.grid=view;
      qiTintActive=qiTintReady;
      return original.apply(this,arguments);
    }finally{
      qiTintActive=tint;
      this.grid=prior;
    }
  };
  qiPaintedLayers.add(layer);
  // A saved layer may have rendered during startup before mod.ready.
  if(layer.lastRun&&layer.lastShow){
    const run=layer.lastRun;
    layer.lastRun=undefined;
    layer.key='';
    layer.update(run,true);
    map.requestRender?.();
  }
}
function qiStartClouds(){
  if(!qiSpringsOn)return;
  qiConnectClouds(tt.map);
  tt.subscribe(()=>{
    if(tt.map?.qi&&!qiPaintedLayers.has(tt.map.qi))safe('bản đồ linh tuyền',()=>qiConnectClouds(tt.map));
  });
}
// Append one swatch to the existing spiritual qi key, keeping the game's
// four swatches and accessibility hints. The native palette is shared.
function qiCloudLegend(handle){
  const file='hud/Legend';
  if(!qiTintReady||!handle.patchable(file).some(p=>p.path===file&&p.names.includes('Legend')))return;
  handle.patch(file,'Legend',original=>function(){
    const tree=original.apply(this,arguments);
    if(!qiPaintedLayers.has(tt.map?.qi))return tree;
    return safe('spring legend',()=>{
      const R=tt.React,outer=tree?.props?.children;
      if(!Array.isArray(outer))return tree;
      const update=panel=>{
        const parts=panel?.props?.children;
        if(!Array.isArray(parts))return panel;
        const i=parts.findIndex(list=>{
          const items=list?.props?.children;
          if(list?.type!=='ul'||list.props.className!=='cg-luoi'||!Array.isArray(items)||items.length!==4)return false;
          return items.every(item=>{
            const icon=item?.props?.children?.[0];
            return icon?.type==='svg'&&icon.props.className==='cg-mau'&&icon.props.children?.[1]?.props?.fillOpacity!=null;
          });
        });
        if(i<0)return panel;
        const list=parts[i],items=list.props.children;
        const svg=items[3].props.children[0],circles=svg.props.children;
        const jade=R.cloneElement(svg,{},circles[0],R.cloneElement(circles[1],{fill:'rgb(8,127,97)'}));
        const sample=R.createElement('li',{key:ID+'_grade_v'},jade,'Linh tuyền bậc V');
        const copy=parts.slice();
        copy[i]=R.cloneElement(list,{},[...items,sample]);
        return R.cloneElement(panel,{},...copy);
      };
      const panels=outer.map(panel=>{
        const children=panel?.props?.children;
        if(!Array.isArray(children)||panel.props['data-ui']!=='panel')return panel;
        const scroller=children.findIndex(child=>child?.props?.className==='cuon');
        if(scroller<0)return panel;
        const next=update(children[scroller]);
        if(next===children[scroller])return panel;
        const copy=children.slice();
        copy[scroller]=next;
        return R.cloneElement(panel,{},...copy);
      });
      return panels.every((panel,i)=>panel===outer[i])?tree:R.cloneElement(tree,{},...panels);
    },tree);
  });
}

function qiSetupSprings(handle){
  if(handle.options?.spirit_springs!==true)return;
  const file=handle.patchable('core/progress/').find(f=>
    (f.path==='core/progress/be_quan'||f.path==='core/progress/seclusion')&&
    f.names?.includes('spiritQiAt'));
  if(!file){
    handle.log?.('Phiên bản trò chơi này không hỗ trợ linh tuyền.');
    return;
  }
  handle.patch(file.path,'spiritQiAt',base=>function(ctx,slot,...args){
    const qi=base.call(this,ctx,slot,...args);
    return safe('tu luyện bên linh tuyền',()=>{
      // No buff for a stranger at an inn or a passing cultivator outdoors.
      // Owned caves include the player's administrative seat caves.
      if(ctx.run.tongMon?.slot!==slot&&!ownedCave(ctx,slot,tt.core.index))return qi;
      return qiSpringQi(ctx,slot,qi);
    },qi);
  });
  qiSpringsOn=true;
  handle.log?.('Đã bật linh tuyền · Bậc I đến V · Tu luyện ở động phủ và trụ sở');
}

// Independent mountain bands. No country, faction or holding is registered.
// Generate identities from seed + terrain, without consuming gameplay RNG.
// The pool draws on the mountain forts of Water Margin and the animal-style
// sobriquets of The Seven Heroes and Five Gallants. Fresh English combinations.
const qiBandTitles=[
 'Song Long','Đào Hoa','Thanh Phong','Cửu Hổ','Bạch Hạc','Hắc Tùng',
 'Hồng Liên','Ngũ Thử','Tuyết Báo','Phi Hồ','Thiết Liễu','Sương Lang',
 'Ngân Lý','Thanh Lộ','Ảnh Mai','Bạch Liên','Thương Ưng','Kim Diên',
 'Huyền Vũ','Lôi Lô','Lạc Tinh','Ngọc Thố','Đồng Linh','Dạ Tước',
 'Khổ Trúc','Phong Nha','Thất Kiếm','Thu Vũ','Chu Tước','Hồng Nhạn',
 'Xích Phong','Hàn Nguyệt','Vụ Hổ','Thiên Cổ','Hoàng Thạch','Vân Báo',
 'Tử Phong','Thạch Hầu','Thanh Long','Huyết Mai'
];
const qiBandGroups=['Hội','Bang','Đảng','Trang','Đoàn','Trại','Minh','Vệ'];
const qiBandChief=['','enemy.ac_ba','enemy.luc_lam_khach','enemy.phi_vuong','enemy.hai_diem_la','enemy.phuc_hai_dao_chu'];
const qiBandGuard=['','enemy.son_tac','enemy.ac_ba','enemy.luc_lam_khach','enemy.phi_vuong','enemy.hai_diem_la'];
const qiBandSize=[null,[3,5],[5,8],[8,12],[12,18],[18,25]];
const qiBandEscorts=[0,1,1,2,2,3];
const qiClaimYears=10;
const qiGangReason='Đánh bại sơn trại trước · ';
const qiBandEvent='ev.quiet_insight_mountain_';
const qiBandWorlds=new WeakMap();
let qiBandsReady=false;
function qiBandRoster(ctx){
  const w=ctx.world,seed=String(ctx.run.seed)+'|'+ctx.run.kiep+'|mountains';
  const current=qiBandWorlds.get(w);
  if(current?.seed===seed)return current.sites;
  const sites=new Map(),rng=tt.core.index.Rng.fromSeed(seed);
  const pool=rng.shuffle(qiBandGroups.flatMap(group=>qiBandTitles.map(style=>({style,group}))));
  const ranks=tt.core['admin/found'];
  for(const p of w.slots){
    if(p.haven||p.co_dinh||p.an||p.dao||p.ngoaiHai||
       !ranks.isOpenGround(ctx,p.id)||!ranks.isMountain(ctx,p.id))continue;
    const grade=qiSpringGrade(w,p.id);
    if(!grade||!qiBandSize[grade])continue;
    // Shuffle once per life, then draw without replacement on the original map.
    const {style,group}=pool[sites.size%pool.length];
    const count=rng.int(...qiBandSize[grade]);
    sites.set(p.id,{name:style+' '+group,chief:'Trại chủ '+style,grade,realm:grade,count,guards:qiBandEscorts[grade]});
  }
  qiBandWorlds.set(w,{seed,sites});
  return sites;
}
function qiGangTime(run,slot){
  const until=run?.modData?.[ID]?.mountains?.cleared?.[slot];
  return Number.isFinite(until)&&until>run.nam?until-run.nam:0;
}
function qiBandSite(ctx,slot){
  if(!qiBandsReady||!slot||!ctx?.world?.slots||!ctx.run?.nhanVat)return;
  const band=qiBandRoster(ctx).get(slot);
  if(!band)return;
  const C=tt.core,L=C.index,r=ctx.run;
  if(r.noiChon?.[slot]?.chuNhan||!L.isWild(ctx,slot,r)||L.dongPhuTai(ctx,slot))return;
  if(C['world/relic_sites'].isUnclaimedRelicSite(ctx,slot)||
      C['world/wild_master'].wildMasterAt(ctx,slot)||C['world/wild_master'].isWildMasterVacant(ctx,slot))return;
  return band;
}
function qiGangAt(ctx,slot){
  if(!qiBandsReady||!ctx?.run||qiGangTime(ctx.run,slot))return null;
  return safe('thế lực chiếm núi',()=>qiBandSite(ctx,slot),null)??null;
}
function qiBandRank(g){
  return tt.core.index.canhGioi(g.realm)?.ten||['','Luyện Khí','Trúc Cơ','Kết Đan','Nguyên Anh','Hóa Thần'][g.realm];
}
function qiBandInfo(g){
  return g.count+' người · Trại chủ '+qiBandRank(g);
}
function qiBandNotice(ctx,slot){
  if(!qiBandsReady)return '';
  const site=qiBandSite(ctx,slot);
  if(!site)return '';
  const left=qiGangTime(ctx.run,slot);
  return left?'Đã hạ sơn trại · Còn '+duration(left)+' để chiếm núi':site.name+' · '+qiBandInfo(site);
}
function qiBandChallenge(grade){
  const n=qiBandEscorts[grade];
  return {
    id:qiBandEvent+grade,kind:'chien_dau',weight:0,ten:'Khiêu chiến sơn trại',
    vars:Object.fromEntries(['lc_band','lc_site','lc_count','lc_rank','lc_chief','lc_mountain'].map(k=>[k,{from:'engine'}])),
    text:'{lc_band} có {lc_count} người trấn giữ {lc_site}. Ngươi sẽ tỉ thí với trại chủ cảnh giới {lc_rank} cùng '+['','một hộ vệ','hai hộ vệ','ba hộ vệ'][n]+', chỉ phân thắng bại, không lấy mạng. Nếu ngươi thắng, họ sẽ rời núi trong mười năm. Các điều kiện lập động phủ hay tông môn vẫn giữ nguyên.',
    choices:[
      {text:'Khiêu chiến trại chủ',effects:[
        {combat:qiBandChief[grade],ten:'{lc_chief}',muc:grade>=3?'tinh_anh':'thuong',
         kem:[{id:qiBandGuard[grade],so:n,muc:'thuong'}],
         co_luat:true,thuong_toi_da:1,khong_gay_thu:true,xu_tri:false},
        {quiet_insight_clear_camp:grade,if:'won'},
        {log:'Sơn trại vẫn trấn giữ ngọn núi này.',if:'lost'}
      ]},
      {text:'Rời đi trong hòa bình',effects:[]}
    ]
  };
}
function qiBandVictory(grade,ctx,effect,h){
  const r=ctx.run,enc=r.active;
  // Called by the victory branch of our own encounter, never a global combat
  // listener. Never grant two windows, including after an in-battle reload.
  if(ctx.readOnly||!enc||enc.id!==qiBandEvent+grade||!enc.nodeFlags?.won||
     enc.nodeFlags.lost||enc.nodeFlags.fled||enc.nodeFlags.enemy_fled||
     enc.slot!==r.viTri||enc.vars?.lc_mountain!==enc.slot||qiGangTime(r,enc.slot))return;
  const d=h.data()||{},old=d.mountains||{},cleared={};
  for(const [id,date] of Object.entries(old.cleared||{})){
    if(Number.isFinite(date)&&date>r.nam)cleared[id]=date;
  }
  cleared[enc.slot]=r.nam+qiClaimYears;
  h.setData({...d,mountains:{...old,cleared}});
  h.log(enc.vars.lc_band+' đã bại trận tại '+enc.vars.lc_site+'. Sơn trại sẽ rời núi trong mười năm. Các điều kiện lập động phủ hay tông môn vẫn giữ nguyên.');
}
function qiBandSetup(handle){
  // Keep the encounter IDs available after switching gangs off. Otherwise
  // an existing save reports the whole mod missing, even outside combat.
  // Weight zero excludes them from the game's random encounter pool.
  if(![handle.addPlaceRow,handle.addAction,handle.addEffect,handle.addContent].every(f=>typeof f==='function'))return;
  handle.addEffect('quiet_insight_clear_camp',qiBandVictory);
  handle.addContent({'encounters/quiet_insight_mountains.yaml':[1,2,3,4,5].map(qiBandChallenge)});
  if(handle.options?.mountain_gangs!==true)return;
  handle.addAction('challenge_gang',(ctx,args,h)=>{
    const r=ctx.run,slot=r?.viTri;
    if(ctx.readOnly||!r||r.ketThuc||r.active||r.tran||r.realmTrip||!slot||slot!==args?.slot)return 'khong_tick';
    const band=qiGangAt(ctx,slot);
    if(!band)return 'khong_tick';
    const vars={lc_band:band.name,lc_chief:band.chief,lc_count:String(band.count),lc_rank:qiBandRank(band),
      lc_mountain:slot,lc_site:tt.core.index.tenNoi(ctx,r,slot)||'ngọn núi này'};
    if(!h.openEncounter(qiBandEvent+band.grade,vars))h.refuse('Hiện chưa thể khiêu chiến sơn trại.');
    return 'khong_tick';
  });
  handle.addPlaceRow((ctx,place)=>{
    if(place.closed||ctx.run?.viTri!==place.slot||ctx.run.realmTrip||ctx.run.ketThuc)return;
    const g=qiGangAt(ctx,place.slot);
    if(!g)return;
    const guards=g.guards===1?'một hộ vệ':g.guards+' hộ vệ';
    return [{key:'mountain_gang',label:'Khiêu chiến · '+g.name,
      note:qiBandInfo(g)+' cùng '+guards,action:'challenge_gang',args:{slot:place.slot}}];
  });
  qiBandHooks=qiGangBlocks(handle);
}
let qiBandHooks=false;
function qiBandReady(){
  if(!qiBandHooks)return;
  const C=tt.core,E=tt.content?.encounters;
  const ok=[1,2,3,4,5].every(g=>E?.has(qiBandEvent+g)&&tt.content.enemies.has(qiBandChief[g])&&tt.content.enemies.has(qiBandGuard[g]));
  const api=[C.index.Rng?.fromSeed,C.index.Rng?.prototype?.shuffle,C.index.Rng?.prototype?.int,C.index.isWild,C.index.dongPhuTai,C['admin/found']?.isMountain,C['admin/found']?.isOpenGround,
    C['world/relic_sites']?.isUnclaimedRelicSite,C['world/wild_master']?.wildMasterAt,C['world/wild_master']?.isWildMasterVacant];
  qiBandsReady=ok&&api.every(f=>typeof f==='function');
  mod.log?.(qiBandsReady?'Đã bật sơn trại · Đánh bại trại chủ để chiếm núi':'Không thể bật sơn trại · Giữ nguyên điều kiện lập cơ sở của trò chơi');
}

// Only the player's three settlement routes. In particular, do not replace
// isMountain, isOpenGround, wildMasterAt, or NPC faction expansion rules.
function qiGangBlocks(handle){
  if(handle.options?.mountain_gangs!==true)return false;
  const hooks=handle.patchable('core/');
  const cave=hooks.find(f=>['core/progress/dong_phu','core/progress/cave_dwelling'].includes(f.path))?.path;
  const found='core/admin/found', move='core/admin/move_sect', encounter='core/encounter/encounter';
  for(const [path,...names] of [
    [cave,'foundCaveBlock'],[found,'foundBlock'],[encounter,'currentChoices'],
    [move,'siteBlock','moveSectBlock','moveSectPlan','moveSect']
  ]){
    if(!hooks.some(f=>f.path===path&&names.every(name=>f.names.includes(name)))){
      handle.log?.('Không thể bật sơn trại · Thiếu hàm kiểm tra vị trí lập cơ sở');
      return false;
    }
  }
  function reason(ctx,slot){
    if(!slot||!ctx?.run)return;
    const gang=qiGangAt(ctx,slot);
    if(gang)return qiGangReason+gang.name;
  }
  handle.patch(cave,'foundCaveBlock',base=>function(ctx,slot){
    return base.apply(this,arguments)??reason(ctx,slot);
  });
  // An encounter opened before enabling gangs can be resumed from a save.
  // Recheck the native condition BEFORE its half-year excavation effect.
  handle.patch(encounter,'currentChoices',base=>function(ctx,def,enc){
    const choices=base.apply(this,arguments);
    if(enc?.id!=='ev.khai_phu'||!Array.isArray(choices)||!reason(ctx,enc.slot??ctx.run.viTri))return choices;
    return choices.map(c=>c.effects?.some(e=>e.lap_dong_phu)?
      {...c,requires:{...c.requires,lap_dong_phu_duoc:true}}:c);
  });
  // Both the preview and the commit call foundBlock. The game checks again
  // after construction and refunds the player if the destination changed.
  handle.patch(found,'foundBlock',base=>function(ctx,route){
    const why=base.apply(this,arguments);
    return why??(route==='wild'?reason(ctx,ctx.run.viTri):undefined);
  });
  // Each of these synchronous checks calls the next one down. Defer the
  // gang reason to the outermost check so site, war, cooldown and financial
  // errors keep their native precedence. After payment the game calls
  // siteBlock directly; its result then follows the native refund path.
  let checkingSite=false,checkingPlan=false,paying;
  handle.patch(move,'siteBlock',base=>function(ctx,key,st,slot){
    const why=base.apply(this,arguments);
    return why??(checkingSite?undefined:reason(ctx,slot));
  });
  handle.patch(move,'moveSectBlock',base=>function(ctx,slot=ctx.run.viTri){
    const prior=checkingSite;
    checkingSite=true;
    let why;
    try{why=base.apply(this,arguments)}finally{checkingSite=prior}
    return why??(checkingPlan?undefined:reason(ctx,slot));
  });
  handle.patch(move,'moveSectPlan',base=>function(ctx,slot=ctx.run.viTri){
    const prior=checkingPlan;
    checkingPlan=true;
    let plan;
    try{plan=base.apply(this,arguments)}finally{checkingPlan=prior}
    if(!plan||plan.why||(paying&&plan[paying]<plan.cost))return plan;
    const why=reason(ctx,slot);
    return why?{...plan,why}:plan;
  });
  handle.patch(move,'moveSect',base=>function(ctx,pay){
    const prior=paying;
    paying=pay==='treasury'?'treasury':'purse';
    try{return base.apply(this,arguments)}finally{paying=prior}
  });
  return true;
}

// A tournament owns its run copy. Even naming a virtual seat can create a
// permanent NPC, and native combat setup can roll and store schools and roots.
const qiTeamCopies=new WeakSet();
function qiTeamSandbox(ctx){
  try{
    const {content,world}=ctx,Rng=tt.core['kernel/rng'].Rng;
    if(!ctx.run?.nhanVat||!ctx.run.npc||!content||!world)return null;
    const {run,meta}=structuredClone({run:ctx.run,meta:ctx.meta});
    const key=run.seed+'|quiet_insight|tournament',streams=new Map();
    // Do not copy rngFor from the game context: it closes over the live run.
    const copy={run,meta,content,world,rng:Rng.fromSeed(key),
      rngFor(channel){
        if(!streams.has(channel))streams.set(channel,Rng.fromSeed(key+'|'+channel));
        return streams.get(channel);
      },
      enc:run.active,noticeLines:[],modEvents:[],readCache:new Map(),sharedCache:new Map()};
    qiTeamCopies.add(copy);
    return copy;
  }catch{return null;}
}
function qiTeamFighter(ctx,id){
  try{
    if(typeof id!=='string'||!id)return null;
    const r=ctx.run,player=id==='player';
    const n=player?r.nhanVat:Object.prototype.hasOwnProperty.call(r.npc,id)&&r.npc[id];
    if(!n||(player?r.ketThuc:!n.song))return null;
    const realm=n.canhGioi,stage=n.tieuCanhGioi??0;
    if(!Number.isInteger(realm)||realm<1||!Number.isInteger(stage)||stage<0)return null;
    const def=player?null:tt.core['character/npc'].findEnemy(ctx,id);
    if(!player&&(!def||def.id!==id))return null;
    const name=player?n.ten:def.ten;
    return name?{id,name,realm,stage}:null;
  }catch{return null;}
}
// Player bouts use the same native combat constructors as a pupil spar,
// with the actual character sheet in the left seat. No allies are summoned
// from the world and no item, wound or death resolution is committed.
function qiTeamPlayerBout(ctx,opponent,key){
  const C=tt.core,S=C['combat/setup'],content=ctx.content;
  const req={enemyId:opponent.id,muc:'thuong',batBuoc:true,coLuat:true,xem:true};
  const base=C['character/npc'].findEnemy(ctx,opponent.id);
  const def=C['combat/enemyStage'].enemyAtCombatStage(ctx,req,base,'leader');
  const build=C['combat/enemyBuild'].enemyBuildFor(ctx,req,def,'leader',req.muc);
  const ta=S.createPlayerSide(ctx.run.nhanVat,content);
  const foe=S.buildEnemies(ta,def,content,req,build);
  foe.reqId=opponent.id;
  const rng=C['kernel/rng'].Rng.fromSeed(key);
  const s=S.createCombat(ta,[foe],req,Math.floor(rng.next()*2**32));
  s.spectate={npcId:'player',guidesLeft:0,momentsSeen:[],style:'default'};
  return s;
}
function qiTeamDuel(ctx,idA,idB,seed){
  try{
    if(idA===idB)return null;
    const a=qiTeamFighter(ctx,idA),b=qiTeamFighter(ctx,idB);
    if(!a||!b)return null;
    // The two native AI roles use different stat modifiers and actions.
    // Draw seats from the match seed so neither faction owns one role.
    const pair=idA<idB?[a,b]:[b,a];
    const key=JSON.stringify(['quiet_insight',ctx.run.seed,'duel',String(seed),pair[0].id,pair[1].id]);
    const player=idA==='player'||idB==='player';
    if(player?pair[1].id==='player':tt.core['kernel/rng'].Rng.fromSeed(key+'|seats').chance(0.5))pair.reverse();
    const [left,right]=pair;
    // Clone the run once per tournament. Copy the competitors again per
    // bout so a previous opponent cannot influence the next kit or roots.
    let arena=qiTeamCopies.has(ctx)?ctx:qiTeamSandbox(ctx);
    if(!arena)return null;
    const r=arena.run,npc={...r.npc};
    for(const id of [idA,idB])if(id!=='player')npc[id]=structuredClone(npc[id]);
    const run={...r,npc,nhanVat:structuredClone(r.nhanVat)};
    arena={...arena,run,readCache:new Map(),sharedCache:new Map()};
    const P=tt.core['combat/pupilFight'];
    const s=left.id==='player'?qiTeamPlayerBout(arena,right,key):
      P.buildPupilFight(arena,left.id,{npcId:right.id,name:right.name,muc:'thuong'},key,{guides:0});
    P.runPupilFight(arena.content,s);
    if(!s.ketThuc||!Number.isInteger(s.hiep)||s.hiep<1)return null;
    const outcome=P.fightOutcome(s);
    return {winner:outcome.won?left.id:right.id,rounds:s.hiep};
  }catch{return null;}
}

// The native manual ceremony path is separate from faction simulation.
// Never edit ASCEND_RULES, the world map, a faction tier or a saved score.
const qiRankGrades=Object.freeze({
  hao_toc:1,tieu_gia_toc:2,gia_toc:3,the_gia:4,
  mon_phai:3,tong_mon:4,dai_tong_mon:5
});
let qiRankHooks=false,qiRankLive=false;
function qiRankSeat(ctx,key){
  if(!qiRankLive||!key)return;
  const st=ctx.run.admin?.[key];
  if(!st||st.role!=='head'||(st.kind!=='clan'&&st.kind!=='sect'))return;
  const L=tt.core.index,clan=st.kind==='clan';
  const owned=clan?L.clanAdmin(ctx):L.ownAdmin(ctx);
  if(owned?.key!==key)return;
  const info=L.infoOf(ctx,key);
  if(!info||!qiRankGrades[info.tier])return;
  // The ceremony can start at a branch. Only the actual seat supplies qi.
  const grade=qiSpringGrade(ctx.world,info.home);
  if(!grade)return;
  return {clan,grade,home:info.home,tier:info.tier,fixed:!clan&&!L.isSelfSect(ctx,key)};
}
function qiRankSpring(ctx,key){
  const seat=qiRankSeat(ctx,key);
  if(!seat)return;
  const best={...seat,level:seat.grade};
  if(seat.fixed&&seat.grade<5){
    // A sect the player inherited cannot use the relocation action. Only
    // holdings that the engine currently credits to this sect can help.
    const H=tt.core['world/holdings'];
    for(const id of H.holdingsOf(ctx,key)){
      const grade=qiSpringGrade(ctx.world,id);
      if(grade<=best.level)continue;
      best.level=grade;
      best.holding=H.holdingName(ctx,id);
      if(grade===5)break;
    }
  }
  return best;
}
function qiSpringRule(ctx,key,rule){
  if(!rule||!qiRankGrades[rule.to]||!qiRankSeat(ctx,key))return rule;
  const min={...rule.min};
  for(const name of ['power','prestige']){
    if(Number.isFinite(min[name]))min[name]=Math.max(0,min[name]-5);
  }
  return {...rule,min};
}
function qiRankLabel(grade){return qiSpringNames[grade]||'—'}
function qiRankSiteText(site){
  return (site.clan?'Phủ đệ':'Tổng đàn')+' · Linh tuyền '+qiRankLabel(site.grade)+
    (site.holding?' · '+site.holding+' · Linh tuyền '+qiRankLabel(site.level):'');
}
function qiRankNeedText(site,need){
  const where=site.clan?'tại phủ đệ':site.fixed?'tại tổng đàn hoặc một sản nghiệp của tông môn':'tại tổng đàn của tông môn';
  return 'Cần linh tuyền bậc '+qiRankLabel(need)+' '+where+' · Cao nhất hiện có '+qiRankLabel(site.level);
}
function qiRankAdvice(site){
  if(site.fixed)return 'Tông môn này không thể dời đi. Có thể dùng linh tuyền tại sản nghiệp đã thuộc về tông môn. Sản nghiệp đang chờ tiếp quản không được tính.';
  return site.clan?'Hãy dời phủ đến thôn trấn có linh tuyền đủ bậc. Linh tuyền tại chi nhánh hoặc sản nghiệp không được tính.':
    'Hãy dời tông môn đến ngọn núi có linh tuyền đủ bậc. Chỉ tính linh tuyền tại tổng đàn.';
}
function qiSetupRanks(handle){
  if(handle.options?.spring_advancement!==true||qiRankHooks)return false;
  const file='core/admin/ascend';
  const hooks=handle.patchable(file).find(p=>p.path===file)?.names;
  if(!['ascendRule','ascendCost','ascendTierBlock','ascendLines','ascendTier','tickAscendStreak'].every(k=>hooks?.includes(k))){
    handle.log?.('Không thể áp dụng điều kiện linh tuyền khi thăng bậc · Giữ nguyên quy tắc hành lễ');
    return false;
  }
  // The engine consults the same rule for the council streak, transaction
  // and UI. It alone performs the debit and the one-year ceremony.
  handle.patch(file,'ascendRule',base=>function(ctx,key){
    return qiSpringRule(ctx,key,base.apply(this,arguments));
  });
  handle.patch(file,'ascendCost',base=>function(ctx,key,rule){
    const price=base.apply(this,arguments);
    if(!qiRankGrades[rule?.to]||!Number.isFinite(price)||price<=0||!qiRankSeat(ctx,key))return price;
    return Math.max(1,Math.round(price*.70));
  });
  function requirement(ctx,key){
    const site=qiRankSpring(ctx,key);
    if(!site)return;
    const rule=tt.core['admin/ascend'].ascendRule(ctx,key);
    const need=qiRankGrades[rule?.to];
    if(need)return {site,need,ok:site.level>=need};
  }
  handle.patch(file,'ascendTierBlock',base=>function(ctx,key,st){
    const why=base.apply(this,arguments);
    if(why||!qiRankLive||st.role!=='head')return why;
    const req=requirement(ctx,key);
    return req&&!req.ok?qiRankNeedText(req.site,req.need):why;
  });
  handle.patch(file,'ascendLines',base=>function(ctx,key,st){
    const lines=base.apply(this,arguments);
    if(!qiRankLive||!lines?.length||st.role!=='head')return lines;
    const req=requirement(ctx,key);
    if(!req)return lines;
    const {site,need,ok}=req;
    const label='Bậc kế tiếp · Linh tuyền '+qiRankLabel(need)+' · '+qiRankSiteText(site);
    const row={label:label+(site.fixed&&!ok?' · Có thể dùng linh tuyền tại sản nghiệp của tông môn':''),amount:0,ok};
    // Keep the realm and price in their native positions at the end.
    return [...lines.slice(0,-2),row,...lines.slice(-2)];
  });
  qiRankHooks=true;
  return true;
}
function qiRanksReady(){
  if(!qiRankHooks)return false;
  const L=tt.core.index,H=tt.core['world/holdings'];
  qiRankLive=[L.clanAdmin,L.ownAdmin,L.infoOf,L.isSelfSect,H?.holdingsOf,H?.holdingName,
    tt.core['admin/ascend']?.ascendRule,qiSpringGrade].every(f=>typeof f==='function');
  mod.log?.(qiRankLive?'Đã bật điều kiện linh tuyền khi thăng bậc · Giảm 30% chi phí hành lễ':
    'Không thể áp dụng điều kiện linh tuyền khi thăng bậc · Giữ nguyên quy tắc hành lễ');
  return qiRankLive;
}

// Unowned sites in reach are distinct from sites granted by the game.
// A move may also gain a holding near a retained branch, outside this area.
function qiSurveyPlan(ctx,slot,detail=false){
  const r=ctx.run;
  if(!live||!slot||r?.viTri!==slot||!r.factionLive||r.realmTrip||r.ketThuc)return;
  const C=tt.core,L=C.index,H=C['world/holdings'],M=C['admin/manor'];
  if(typeof M?.manorCost!=='function'||M.manorCost(ctx,slot)==null)return;
  const own=L.clanAdmin(ctx);
  if(own&&(own.st.role!=='head'||L.infoOf(ctx,own.key)?.home===slot))return;
  const move=own&&C['admin/move_manor']?.movePlan?.(ctx,slot);
  const site=ctx.world.slotById.get(slot),radius=C['balance/admin']?.CLAN_HOLDING_RADIUS;
  if(!site||!Number.isFinite(radius))return;
  const local=H.holdingSites(ctx).filter(p=>
    Math.hypot(p.x-site.x,p.y-site.y)<=radius&&!H.holdingOwner(ctx,p.slot));
  const gain=move?.gain??(own?[]:M.manorHoldingPlan(ctx,slot));
  const drop=move?.drop??[],keep=move?.keep??[];
  const why=own?move?.why:M.manorBlock(ctx,slot);
  const route=move?'Dời phủ':own?'Chi nhánh':'Lập phủ';
  const note=why?route+' · Chưa thể thực hiện':own&&!move?'Phạm vi chi nhánh':
    route+' · +'+gain.length+(drop.length?' −'+drop.length:'');
  const out={label:'Sản nghiệp · '+local.length+' nơi vô chủ gần đây',note};
  if(!detail)return out;
  const names=rows=>rows.map(x=>({
    name:x.name||H.holdingName(ctx,x.slot),kind:x.kindName||H.holdingKindName(x.kind),
    income:x.income,slot:x.slot
  }));
  const granted=new Set(gain.map(x=>x.slot));
  const outside=gain.some(x=>!local.some(p=>p.slot===x.slot));
  const branchWhy=own&&C['admin/branch']?.openBranchBlock?.(ctx,own.key,own.st);
  return {...out,route,why,move:!!move,branch:!!own&&!move,outside,branchWhy,
    town:L.tenNoi(ctx,r,slot),gain:names(gain),drop:names(drop),keep:names(keep),
    delta:move?.delta??gain.reduce((n,x)=>n+Math.round(x.income),0),
    other:names(local.filter(x=>!granted.has(x.slot)))};
}
function qiSurveyDialog(d){
  qiModal('Sản nghiệp · '+d.town,(host,dialog)=>{
    dialog.classList.add('qi-vote-pop');
    const node=qiNode;
    const info=text=>node(host,'div','qi-v-detail',text);
    const amount=v=>(v>0?'+':'')+v.toLocaleString()+' / năm';
    const pair=(left,right,tone='')=>{
      const row=node(host,'div','qi-v-pair qi-v-detail');
      node(row,'span','',left);
      node(row,'b',tone,right);
    };
    const group=(title,rows,sign=0)=>{
      if(!rows.length)return;
      node(host,'div','qi-v-heading',title+' · '+rows.length);
      for(const x of rows){
        pair(x.name,sign?amount(Math.round(x.income)*sign):x.kind,sign>0?'qi-v-good':sign<0?'qi-v-danger':'qi-v-year');
      }
    };
    if(d.branch)info('Các địa điểm trong phạm vi chi nhánh');
    else pair(d.route+' · Thu nhập từ sản nghiệp',amount(d.delta),d.delta<0?'qi-v-danger':'qi-v-good');
    if(d.why)node(host,'div','qi-v-alert',d.why);
    if(d.outside)info('Khi dời phủ, tính cả những nơi gần các chi nhánh giữ lại.');
    if(!d.branch&&!d.gain.length&&d.other.length)info('Sẽ không nhận thêm sản nghiệp nào.');
    group('Sẽ nhận',d.gain,1);
    group('Phải bỏ',d.drop,-1);
    if(d.keep.length)info('Sản nghiệp giữ lại · '+d.keep.length);
    group(d.branch?'Vô chủ gần đây':'Vô chủ gần đây · Chưa được nhận',d.other);
    if(!d.gain.length&&!d.other.length)info('Quanh đây không có sản nghiệp vô chủ.');
    if(d.branch||d.move){
      node(host,'div','qi-v-heading','Chi nhánh');
      if(d.branchWhy)info(d.branchWhy);
      info('Chi nhánh hoàn tất sẽ mở rộng phạm vi quản lý. Hãy nhận riêng từng sản nghiệp vô chủ trong giới hạn cho phép.');
    }
  });
}
function qiSetupSurvey(handle){
  if(handle.options?.territory!==true||!handle.addPlaceRow||!handle.addAction)return;
  handle.addPlaceRow((ctx,place)=>{
    if(place.closed)return;
    const d=safe('khảo sát sản nghiệp',()=>qiSurveyPlan(ctx,place.slot));
    if(d)return [{key:'holdings_survey',label:d.label,note:d.note,action:'holdings_survey',args:{slot:place.slot}}];
  });
  handle.addAction('holdings_survey',(ctx,args)=>{
    const r=ctx.run;
    if(!ctx.readOnly&&r&&!r.active&&!r.tran){
      safe('chi tiết khảo sát sản nghiệp',()=>{
        const d=qiSurveyPlan(ctx,args?.slot,true);
        if(d)qiSurveyDialog(d);
      });
    }
    return 'khong_tick';
  });
}

// The same player may lead a clan and a sect. One purse is available
// across both. Rotation uses game years, never the global random stream.
function qiRegionalCup(ctx,d){
  if(!d.book)return;
  const year=ctx.run.nam,wait=(d.book.cupUntil||0)-year;
  if(wait>0)return {wait:duration(wait)};
  const band=qiSeriesTier[d.tier],country=ctx.world.info(d.home).quocGia;
  if(!country)return;
  const ids=[null,['tu_kim','phong_van_thach','huyen_suong_thach'],
    ['thien_ngoai_van_thiet','tu_loi_tinh','han_dong_huyen_tinh'],
    ['canh_kim_tinh','huyen_loi_tinh','hon_nguyen_kim_tuy']][band];
  const eligible=ids.map(x=>'item.'+x).filter(id=>{
    const it=ctx.content.items.get(id);
    return it?.loai==='nguyen_lieu'&&!it.theo_kiep&&it.pham_cap===band+3;
  });
  if(!eligible.length)return;
  const rivals=[];
  for(const r of d.rivals){
    if(r.cooldown||qiSeriesTier[r.tier]<band||ctx.world.info(r.home).quocGia!==country||ctx.run.admin?.[r.key]?.war)continue;
    if(tt.core['world/faction'].factionMembers(ctx,r.key).length<3)continue;
    rivals.push(r);
    if(rivals.length>=5)break;
  }
  if(!rivals.length)return;
  const index=Math.floor(year/5),item=eligible[index%eligible.length];
  return {rivals,item,name:ctx.content.items.get(item).ten};
}

// A chronicle belongs to one generated map and one life. Keep identifiers
// native and the journal separate from ownership. It is never replayed on
// load. An eventual world importer must explicitly reconcile both.
let qiTerritoryOn=false,qiResultTicket=null,qiResultMessage=null;
const qiSeriesSizes=[null,[3,6],[5,15],[7,30]];
const qiSeriesTier={hao_toc:1,tieu_gia_toc:1,gia_toc:2,the_gia:3,mon_phai:1,tong_mon:2,dai_tong_mon:3,toc:3};
const qiCost=realm=>[0,1,2,3,5,8][realm]??8;
function qiLandBook(ctx){
  const r=ctx.run,b=r.modData?.[ID]?.territory;
  if(b&&b.version!==1)return null;
  const world=ctx.world.id,seed=r.seed,life=r.kiep;
  if(b&&b.world===world&&b.seed===seed&&b.life===life){
    if(![b.history,b.grants,b.contests].every(Array.isArray))return null;
    // v1.8.0–1.8.1 stored no stake on timers. Only discard a timer
    // identified as a friendly by the same pair and exact match date.
    // Tag retained timers so a later friendly on that day cannot mask one.
    if(b.contests.every(c=>c.stake&&c.stake!=='friendly'))return b;
    const contests=[];
    for(const c of b.contests){
      const matches=c.stake?[]:b.history.filter(e=>e.type==='match'&&e.key===c.key&&e.foe===c.foe&&e.year===c.year);
      if(c.stake==='friendly'||(matches.length&&matches.every(e=>e.stake==='friendly')))continue;
      contests.push(c.stake?c:{...c,stake:'competitive'});
    }
    return {...b,contests};
  }
  return {version:1,world,seed,life,history:[],grants:[],contests:[],sequence:0};
}
function qiLandNext(ctx,row,grant){
  const b=qiLandBook(ctx),year=ctx.run.nam;
  if(!b)return;
  const sequence=b.sequence+1;
  const grants=b.grants.filter(g=>g.until>year&&!(grant&&grant.slot===g.slot&&grant.key===g.key));
  const contests=b.contests.filter(g=>g.until>year);
  if(grant)grants.push({...grant,until:year+10});
  if(row.type==='match'&&row.stake!=='friendly')contests.push({key:row.key,foe:row.foe,stake:row.stake,year,until:year+5});
  // Keep recent practice results without displacing the 40 world events.
  let official=0,practice=0;
  const history=[{...row,year,sequence},...b.history].filter(e=>e.stake==='friendly'?++practice<=40:++official<=40);
  return {...b,sequence,grants,contests,...(row.stake==='cup'?{cupUntil:year+5}:{}),history};
}
function qiLandFits(ctx,book){
  return book&&new TextEncoder().encode(JSON.stringify({...ctx.run.modData?.[ID],territory:book})).length<251904;
}
function qiLandSite(ctx,id){
  return id&&ctx.world.slotById.has(id)?tt.core.index.tenNoi(ctx,ctx.run,id)||ctx.world.info(id).ten:id;
}
function qiLandName(ctx,key){
  return key&&tt.core['world/faction'].sectInfo(ctx,key)?.place?.ten||key;
}
function qiLandGrade(ctx,slot){return ['–','I','II','III','IV','V'][qiSpringGrade(ctx.world,slot)]}
function qiHostClan(ctx,slot){
  if(!slot||!ctx.run?.factionLive||!ctx.world.slotById.has(slot))return;
  const town=ctx.world.info(slot).diaDanh;
  if(!['tran','quan_ai','thanh','kinh_do'].includes(town?.loai)||town?.cap==='village')return;
  const F=tt.core['world/faction'],places=tt.core.index.clansAt(ctx,slot);
  return places.map(p=>F.sectInfo(ctx,p.id)).filter(f=>f&&f.home===slot&&ctx.run.factionLive[f.slot]&&!f.place.an&&!ctx.run.factionOverlay?.[f.slot]?.hidden)
    .sort((a,b)=>qiRankGrades[b.tier]-qiRankGrades[a.tier]||a.slot.localeCompare(b.slot))[0];
}
function qiHasWrit(ctx,key,foe,slot){
  return qiLandBook(ctx)?.grants.find(g=>g.key===key&&(g.war||g.foe===foe)&&g.slot===slot&&g.until>ctx.run.nam);
}
function qiLandLock(ctx,slot){
  if(!live||!qiTerritoryOn||!ctx.run||!ctx.run.factionLive)return;
  const host=qiHostClan(ctx,slot);
  if(!host)return;
  const clan=qiTreasuryHead(ctx,'clan'),owner=clan||qiTreasuryHead(ctx,'sect');
  if(owner&&(host.slot===owner.key||qiHasWrit(ctx,owner.key,host.slot,slot)))return;
  return owner?'Để được lập phủ, hãy đánh bại '+host.place.ten+' bằng cách khiêu chiến hoặc giao chiến.':
    'Thuộc về '+host.place.ten+'. Hãy khởi nghiệp ở một thôn hoặc trấn chưa có chủ.';
}
const qiLandEvents=new Set(['warEnded','warDeclared','manorMoved','sectMoved','holdingChanged','tierAscended','factionFounded']);
function qiLandEvent(ctx,type,ev){
  if(!ev||!qiLandEvents.has(type)||ctx.readOnly||ctx.run.ketThuc)return;
  const r=ctx.run,F=tt.core['world/faction'];
  const key=ev.key||[ev.to,ev.from].find(k=>r.admin?.[k]?.role==='head');
  if(!key||(!r.admin?.[key]&&type!=='factionFounded'))return;
  const row={type,key};
  for(const k of ['foe','slot','from','to','cause','result','kind','attacker','score'])if(ev[k]!=null)row[k]=ev[k];
  const rival=ev.foe&&F.sectInfo(ctx,ev.foe);
  const rivalHome=rival?.home;
  const court=rivalHome&&qiHostClan(ctx,rivalHome)?.slot===ev.foe?rivalHome:null;
  const pending=qiLandBook(ctx)?.campaigns?.find(c=>c.key===key&&c.foe===ev.foe);
  const slot=pending?.slot||court;
  const grant=type==='warEnded'&&ev.result==='win'&&slot?{key,foe:ev.foe,slot,war:true}:null;
  if(grant)row.slot=grant.slot;
  const book=qiLandNext(ctx,row,grant);
  if(book&&(type==='warDeclared'||type==='warEnded')){
    book.campaigns=(book.campaigns||[]).filter(c=>c.key!==key);
    if(type==='warDeclared'&&court)book.campaigns.push({key,foe:ev.foe,slot:court});
  }
  if(!qiLandFits(ctx,book))return;
  (r.modData??={})[ID]={...r.modData?.[ID],territory:book};
}
// Household Affairs and Sect Affairs are themselves encounters. The
// management wait stays open while the player switches admin tabs.
// Match the game's adminBusy rule without clearing or resuming the ledger.
function qiTerritoryBusy(r){
  return !!(r.ketThuc||r.tran||r.realmTrip||(r.active&&r.active.waiting?.kind!=='quan_ly'));
}
// Catalogues are limited to revealed, living factions. No opponent is
// materialized while scrolling or searching.
function qiLandCatalog(ctx,kind,focus=null,cupOnly=false,visit=null){
  const own=qiTreasuryHead(ctx,kind);
  if(!own||!ctx.run.factionLive)return;
  const {key,st}=own,C=tt.core,F=C['world/faction'],H=C['world/holdings'],r=ctx.run;
  const me=F.sectInfo(ctx,key),point=me&&ctx.world.slotById.get(me.home);
  if(!point)return;
  const book=qiLandBook(ctx),rivals=[],seen=new Set(),courts=new Map();
  const rights=kind==='clan'||!qiTreasuryHead(ctx,'clan');
  const branches=new Set(kind==='clan'?H.liveBranches(ctx,key).map(b=>b.slot):[]);
  const holds=H.holdingsOf(ctx,key),cap=H.holdingCap(ctx,key),pending=(st.claims||[]).map(a=>a.slot);
  if(visit&&(!focus||cupOnly||qiHoldingRival(ctx,visit)!==focus))return;
  const onSite=!!visit||focus&&qiOnSiteRival(ctx,focus);
  const known=qiRivalRows(ctx,key,focus,onSite);
  const country=cupOnly&&ctx.world.info(me.home).quocGia;
  for(const v of known){
    if(cupOnly&&(qiSeriesTier[v.tier]<qiSeriesTier[me.tier]||ctx.world.info(v.home).quocGia!==country))continue;
    if(v.own||v.key===key||v.fallen!=null||!r.factionLive[v.key]||!qiSeriesTier[v.tier]||r.factionOverlay?.[v.key]?.hidden||
       H.isOwnFaction(ctx,v.key)||seen.has(v.key)||!['clan','sect','tribe'].includes(v.kind))continue;
    const f=F.sectInfo(ctx,v.key);
    if(!f||f.slot!==v.key||f.guild)continue;
    const cooldown=book?.contests.find(e=>e.key===key&&e.foe===v.key&&e.until>r.nam);
    let court=false,space=false;
    if(!visit&&!cupOnly&&rights&&v.kind==='clan'&&f.home!==me.home){
      if(!courts.has(f.home))courts.set(f.home,qiHostClan(ctx,f.home)?.slot);
      court=courts.get(f.home)===v.key;
      if(court)space=!!C['admin/manor_town'].townKind(ctx,f.home)&&(branches.has(f.home)||C['world/faction_new'].townHasRoom(ctx,f.home));
    }
    seen.add(v.key);
    const hiddenCourt=v.kind==='tribe'&&!qiTribalLocationKnown(ctx,f.home);
    const holdings=cupOnly?[]:H.holdingsOf(ctx,v.key);
    rivals.push({court,space,key:v.key,kind:v.kind,home:f.home,name:f.place.ten,tier:f.tier,
      site:hiddenCourt?'Chưa rõ nơi đặt tộc đình':qiLandSite(ctx,f.home),grade:cupOnly||hiddenCourt?'':qiLandGrade(ctx,f.home),
      hold:visit?holdings.filter(id=>id===visit):holdings,
      cooldown:cooldown?duration(cooldown.until-r.nam):'',dist:Math.hypot(point.x-v.x,point.y-v.y)});
  }
  const recent=book?.contests.find(e=>e.key===key&&e.year+1>r.nam);
  const block=!book?'Cần phiên bản mới hơn để đọc biên niên sử này.':qiTerritoryBusy(r)?'Hãy kết thúc cuộc gặp hiện tại trước.':
    st.war?'Hãy kết thúc chiến dịch trước.':(onSite&&!st.regent?'':C.index.actBlock(ctx,key,st));
  const why=block||(recent?'Lượt tranh đấu tiếp theo sau '+duration(recent.year+1-r.nam)+'.':'');
  return {key,kind,name:me.place.ten,tier:me.tier,home:me.home,site:qiLandSite(ctx,me.home),grade:qiLandGrade(ctx,me.home),
    holds,cap,pending,block,why,rivals:rivals.sort((a,b)=>a.dist-b.dist||a.name.localeCompare(b.name)),book,year:r.nam,
    coins:Math.floor(st.treasury)};
}
// Price the exact stake under the challenger's administration. The game
// supplies the yield and the officer modifier. Never change live ownership
// for a quote. A one-year inspection/draw is not ten years of production.
function qiLossPrices(ctx,d,land,settle){
  const C=tt.core,prices=new Map(),st=ctx.run.admin[d.key];
  const offer=(id,yearly)=>{
    const amount=Math.round(yearly*10);
    if(Number.isSafeInteger(amount)&&amount>0)prices.set(id,{cost:amount,yearly});
  };
  if(settle)offer('settle',C['admin/core'].standardUpkeep(ctx,d.key));
  if(land.length){
    const changes={...ctx.run.holdingChanges};
    for(const h of land)changes[h.slot]=d.key;
    const forecast={...ctx,readOnly:true,readCache:new Map(),sharedCache:new Map(),
      run:{...ctx.run,holdingChanges:changes}};
    const base={...st,inspected:{},ownerDraw:{}};
    for(const row of C['admin/holding'].holdingYields(forecast,d.key,base)){
      if(land.some(h=>h.slot===row.slot))offer(row.slot,row.amount);
    }
  }
  return prices;
}
// NPC factions use prosperity until the game opens a native treasury.
// Keep exact stones with the recipient and value the increase using the
// native wealth share of prosperity. Cap this component at a full reserve.
function qiDefenderAward(ctx,d,foe,amount){
  const r=ctx.run,account=r.admin?.[foe.key];
  if(account){
    if(account===r.admin[d.key]||!Number.isFinite(account.treasury)||account.treasury<0||
       account.treasury+amount>Number.MAX_SAFE_INTEGER)return;
    return {account};
  }
  const before=d.book.reserves?.[foe.key]??0,after=before+amount;
  const faction=r.factionLive?.[foe.key];
  if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(after)||!Number.isFinite(faction?.p))return;
  const share=stones=>Math.min(100,tt.core['admin/stats'].stonesToPoints(ctx,foe.key,stones))/5;
  const gain=Math.min(100-faction.p,share(after)-share(before));
  if(Number.isFinite(gain))return {after,gain:Math.max(0,gain)};
}
function qiOpenReserves(handle,hooks){
  const path='core/admin/succession';
  if(!hooks.some(h=>h.path===path&&h.names.includes('createAdmin')))return;
  handle.patch(path,'createAdmin',base=>function(ctx,key){
    const result=base.apply(this,arguments);
    if(!live||!qiTerritoryOn||ctx.readOnly||qiTeamCopies.has(ctx))return result;
    safe('quỹ dự trữ của bên phòng thủ',()=>{
      const r=ctx.run,b=qiLandBook(ctx),due=b?.reserves?.[key];
      if(!Number.isSafeInteger(due)||due<=0||r.admin?.[key]!==result||
         !Number.isFinite(result?.treasury)||result.treasury+due>Number.MAX_SAFE_INTEGER)return;
      const reserves={...b.reserves};
      delete reserves[key];
      r.modData[ID].territory={...b,reserves};
      result.treasury+=due;
    });
    return result;
  });
}

function qiLandTerms(ctx,d,foe,showCampaign=true){
  const C=tt.core,H=C['world/holdings'],W=C['admin/war'],st=ctx.run.admin[d.key];
  const room=d.holds.length+d.pending.length<d.cap,terms=[];
  const land=foe.hold.map(slot=>({slot,name:H.holdingName(ctx,slot),kind:H.holdingKindName(H.holdingKindAt(ctx,slot)),grade:qiLandGrade(ctx,slot)}));
  const charter=foe.court&&foe.space;
  if(charter&&!qiHasWrit(ctx,d.key,foe.key,foe.home))terms.push({stake:'settle',label:'Lập phủ tại '+foe.site+' · 10 năm'});
  if(room)for(const h of land)if(!d.pending.includes(h.slot))terms.push({stake:h.slot,label:qiHoldingLabel(h)+' · Linh tuyền '+h.grade});
  if(terms.length){
    const prices=qiLossPrices(ctx,d,room?land:[],charter);
    for(const term of terms)Object.assign(term,prices.get(term.stake));
  }
  const war=showCampaign?W.warBlock(ctx,d.key,st,foe.key):null;
  const block=d.block||(ctx.run.admin?.[foe.key]?.war?'Thế lực này đang giao chiến.':'');
  const why=block||(foe.cooldown?'Có thể tranh đấu lại sau '+foe.cooldown+'.':d.why);
  return {block,why,terms,land,room,charter,war,warPlan:!showCampaign||war?null:W.declareWarPreview(ctx,d.key,st,foe.key)};
}
// Pick an affordable full team by maximizing total realm, then stage.
// The captain is included exactly once. The player is that captain.
function qiLineup(pool,slots,budget){
  const best=Array.from({length:slots+1},()=>Array(budget+1));
  if(!pool[0])return;
  best[1][0]={score:0,picks:[pool[0]]};
  for(const unit of pool.slice(1)){
    for(let n=slots;n>=2;n--)for(let pts=budget;pts>=unit.cost;pts--){
      const prev=best[n-1][pts-unit.cost];
      if(!prev)continue;
      const score=prev.score+unit.realm*100+unit.stage;
      if(!best[n][pts]||score>best[n][pts].score)best[n][pts]={score,picks:[...prev.picks,unit]};
    }
  }
  return best[slots].filter(Boolean).sort((a,b)=>b.score-a.score)[0]?.picks;
}
function qiFighters(copy,key,mine,seen){
  const F=tt.core['world/faction'],list=[];
  const add=(id,seat,rank)=>{
    if(!id||seen.has(id))return;
    const f=qiTeamFighter(copy,id);
    if(!f)return;
    if(id==='player')f.name='Ngươi';
    seen.add(id);
    list.push({...f,seat,rank,cost:qiCost(f.realm),realmName:tt.core.index.canhGioi(f.realm)?.ten||'Cảnh giới '+f.realm});
  };
  if(mine)add('player','player','player');
  if(mine&&!list.length)return [];
  for(const seat of F.factionMembers(copy,key)){
    const id=seat.npcId||(seat.virtual&&F.materializeMember(copy,key,seat.seat));
    add(id,seat.seat,seat.rank);
  }
  const first=list.findIndex(f=>f.rank===(mine?'player':'leader'));
  const leader=first<0?null:list.splice(first,1)[0];
  list.sort((a,b)=>b.realm-a.realm||b.stage-a.stage||a.id.localeCompare(b.id));
  if(leader)list.unshift(leader);
  if(list.length)list[0].cost=0;
  return list;
}
function qiMakeDraw(ctx,d,foe){
  const copy=qiTeamSandbox(ctx);
  if(!copy)return {why:'Không thể lập võ đài giao đấu an toàn.'};
  const seen=new Set(),pool=qiFighters(copy,d.key,true,seen),away=qiFighters(copy,foe.key,false,seen);
  for(let i=Math.min(qiSeriesTier[d.tier],qiSeriesTier[foe.tier]);i>0;i--){
    const [slots,budget]=qiSeriesSizes[i],team=qiLineup(pool,slots,budget),other=qiLineup(away,slots,budget);
    if(team&&other)return {copy,pool,team,other,slots,budget};
  }
  return {why:away.length<3?'Đối thủ chưa có đủ ba tu sĩ để xuất trận.':
    pool.length<3?'Thế lực của ngươi cần ba tu sĩ đủ điều kiện xuất trận.':'Không thể xếp đủ người cho cả hai đội trong cùng hạn mức điểm.'};
}
function qiDrawValid(a){
  const {team,other,pool,budget,slots}=a;
  return team[0]===pool[0]&&team.every(f=>pool.includes(f))&&
    new Set([...team,...other].map(f=>f.id)).size===2*slots&&[team,other].every(side=>
      side.length===slots&&side[0].cost===0&&side.reduce((sum,f)=>sum+f.cost,0)<=budget);
}
// A single in-memory receipt is valid only while the originating dialog
// commits its finished simulation. Never trust a submitted winner or price.
function qiRecordMatch(ctx,h,t){
  if(!t||!qiTerritoryOn||!live||ctx.readOnly||!qiDrawValid(t.draw))return 'Đội hình đã thay đổi.';
  // A native military preview in a writable action can advance dormant
  // NPCs (including attempted breakthroughs). Revalidate in isolation and
  // never request a campaign preview when settling a nonlethal contest.
  const view=qiTeamSandbox(ctx);
  if(!view)return 'Chưa thể xác định thứ hạng hiện tại.';
  view.readOnly=true;
  if(t.visit&&t.stake!=='friendly'&&t.stake!==t.visit)return 'Ở đây, ngươi chỉ được tranh sản nghiệp đang ghé thăm.';
  const d=qiLandCatalog(view,t.kind,t.stake==='cup'?null:t.foe,t.stake==='cup',t.visit),foe=d?.rivals.find(x=>x.key===t.foe);
  if(!foe||t.key!==d.key||t.home!==foe.home||t.year!==d.year||t.life!==ctx.run.kiep||t.seed!==ctx.run.seed||
      t.world!==ctx.world.id||t.seq!==d.book?.sequence)return 'Tình thế đã thay đổi. Hãy mở lại mục Khiêu chiến.';
  const terms=qiLandTerms(view,d,foe,false),stake=t.stake;
  const reason=stake==='friendly'?terms.block:terms.why;
  if(reason)return reason;
  const isCup=stake==='cup',cup=isCup&&qiRegionalCup(view,d);
  if(isCup&&(!cup?.rivals?.some(r=>r.key===foe.key)||cup.item!==t.prize))return 'Hội võ trong vùng đã thay đổi.';
  const competitive=!isCup&&stake!=='friendly';
  const cost=competitive?terms.terms.find(c=>c.stake===stake)?.cost:0;
  if(!Number.isSafeInteger(cost)||t.bond!==cost||(competitive&&(!(cost>0)||!(d.coins>=cost))))
    return 'Phần thưởng hoặc khoản bồi thường đã thay đổi. Hãy mở lại mục Khiêu chiến.';
  const won=t.wins>t.draw.slots/2,H=tt.core['world/holdings'];
  const grant=won&&stake==='settle'?{key:d.key,foe:foe.key,slot:foe.home}:null;
  const row={type:'match',key:d.key,foe:foe.key,home:foe.home,stake,wins:t.wins,losses:t.draw.slots-t.wins,
    paid:won?0:cost,...(isCup&&won?{prize:cup.item}:{})};
  const award=row.paid?qiDefenderAward(ctx,d,foe,row.paid):null;
  if(row.paid&&!award)return 'Không thể chuyển linh thạch vào ngân khố đối phương.';
  const next=qiLandNext(ctx,row,grant);
  if(award?.after)next.reserves={...next.reserves,[foe.key]:award.after};
  if(!qiLandFits(ctx,next))return 'Bản lưu không còn chỗ ghi thêm kết quả hội võ.';
  if(isCup&&won){
    const qty=h.countItem(cup.item);
    h.apply({add_item:{id:cup.item,so:1}});
    if(h.countItem(cup.item)!==qty+1)h.refuse('Hãy dọn chỗ trong túi đồ rồi thử lại.');
  }
  if(!isCup&&won&&stake!=='friendly'&&stake!=='settle'){
    if(H.holdingOwner(ctx,stake)!==foe.key||!H.setHoldingOwner(ctx,stake,d.key,'player'))return 'Vùng đất này đã đổi chủ.';
  }
  if(award){
    ctx.run.admin[d.key].treasury-=row.paid;
    if(award.account)award.account.treasury+=row.paid;
    else if(award.gain>0)tt.core['world/faction_life'].bumpProsperity(ctx,foe.key,award.gain);
  }
  // A transfer may also have emitted a holdingChanged event during this action.
  h.setData({...h.data(),territory:award?next:qiLandNext(ctx,row,grant)});
  h.log(d.name+' '+row.wins+' – '+row.losses+' '+foe.name+' · '+t.outcome);
  return '';
}
function qiSetupTerritory(handle){
  if(handle.options?.territory!==true)return;
  const hooks=handle.patchable();
  const need=[['core/kernel/modHooks','emitModEvent'],['core/admin/manor','manorBlock'],['core/admin/move_manor','moveBlock']];
  if(!need.every(([p,n])=>hooks.some(h=>h.path===p&&h.names.includes(n))))return;
  handle.addAction('settle_series',(ctx,arg,h)=>{
    const ticket=qiResultTicket;
    qiResultTicket=null;
    qiResultMessage=qiRecordMatch(ctx,h,ticket);
    if(qiResultMessage)h.refuse(qiResultMessage);
    return 'khong_tick';
  });
  handle.patch('core/kernel/modHooks','emitModEvent',base=>function(ctx,event,data){
    const res=base.apply(this,arguments);
    if(live&&qiTerritoryOn&&ctx.run&&!ctx.readOnly&&qiLandEvents.has(event))
      safe('ghi chép lãnh thổ',()=>qiLandEvent(ctx,event,typeof data==='function'?data():data));
    return res;
  });
  for(const [p,n] of need.slice(1))handle.patch(p,n,base=>function(ctx,town=ctx.run.viTri){
    const reason=base.apply(this,arguments);
    return reason||safe('quyền lập phủ',()=>qiLandLock(ctx,town));
  });
  qiTerritoryOn=true;
  qiOpenReserves(handle,hooks);
}

// A visit permits a match with exactly the manor currently open. It
// confers no authority over other factions, campaigns, or the regional cup.
// The game's known-faction list contains only clans and sects. Its
// Diplomacy list also knows which awakened tribes the player can contact.
function qiOpponent(ctx,key){
  const C=tt.core,r=ctx.run;
  if(!key||!r.factionLive?.[key]||r.factionOverlay?.[key]?.hidden||
     C['world/holdings'].isOwnFaction(ctx,key)||C['world/faction_state'].isFallen(r,key))return;
  const f=C['world/faction'].sectInfo(ctx,key);
  if(!f||f.guild||f.slot!==key||!Object.hasOwn(qiSeriesTier,f.tier)||!ctx.world.hasSlot(f.home))return;
  // A tribe reports clan=true internally. It has a court, never a manor.
  const kind=r.factionOverlay?.[key]?.kind==='tribe'?'tribe':f.clan?'clan':'sect';
  if((kind==='tribe')!==(f.tier==='toc'))return;
  const p=ctx.world.slot(f.home);
  return {key,kind,home:f.home,tier:f.tier,x:p.x,y:p.y};
}
function qiRivalRows(ctx,own,focus,onSite){
  const C=tt.core;
  if(onSite){
    const target=qiOpponent(ctx,focus);
    return target?[target]:[];
  }
  const tribe=focus&&ctx.run.factionOverlay?.[focus]?.kind==='tribe';
  if(focus&&!tribe)return C['world/known_factions'].knownFactions(ctx).filter(f=>f.key===focus);
  const rows=focus?[]:[...C['world/known_factions'].knownFactions(ctx)];
  for(const {key} of C['admin/war'].nearbyFactions(ctx,own)){
    if((focus&&key!==focus)||ctx.run.factionOverlay?.[key]?.kind!=='tribe')continue;
    const rival=qiOpponent(ctx,key);
    if(rival)rows.push(rival);
  }
  return rows;
}
function qiHoldingLabel(h){
  return h.name.startsWith(h.kind+' ')?h.name:h.name+' · '+h.kind;
}
function qiTribalLocationKnown(ctx,id){
  const C=tt.core;
  return ctx.world.haven(id)?C['world/haven'].havenKnownTo(ctx,id):C['world/fog'].isSlotRevealed(ctx,id);
}
function qiTribeSites(ctx,f){
  const C=tt.core,world=ctx.world;
  const rows=[];
  for(const id of [f.home,...C['world/tribe_war'].tribeCamps(ctx,f.key)]){
    if(!world.hasSlot(id)||!qiTribalLocationKnown(ctx,id))continue;
    rows.push({id,name:qiLandSite(ctx,id),grade:qiLandGrade(ctx,id),type:id===f.home?'Tộc đình':'Doanh trại'});
  }
  return rows;
}
// A visit only provides authority at this exact occupied holding. Resolve
// ownership from the game each time, including in the isolated commit check.
function qiHoldingRival(ctx,slot){
  const H=tt.core['world/holdings'],r=ctx.run;
  if(!live||!qiTerritoryOn||!slot||r.viTri!==slot||r.active||r.subPlace||qiTerritoryBusy(r)||
      !r.factionLive||!ctx.world.hasSlot(slot)||!H.holdingKindAt(ctx,slot))return;
  return qiOpponent(ctx,H.holdingOwner(ctx,slot))?.key;
}
function qiCanVisitHolding(slot){
  return !!(live&&qiTerritoryOn&&read(ctx=>qiHoldingRival(ctx,slot)&&qiChallengeKinds(ctx).length));
}
function qiOpenHoldingChallenge(slot){
  safe('tranh sản nghiệp',()=>{
    const route=read(ctx=>{
      const key=qiHoldingRival(ctx,slot);
      return key&&{source:'holding',slot,key,available:qiChallengeKinds(ctx)};
    });
    if(route?.available.length)qiOpenLand(route.available[0],route);
  });
}

// The place panel formats ownership as a translated Scenery status, separate
// from numbered activities. Keep that line above the activities even when
// Scenery folds or the description scrolls on small phones.
function qiSetupHoldingChallenge(handle){
  const path='hud/RunPanels',R=tt.React;
  if(!qiTerritoryOn||!handle.patchable(path).some(p=>p.path===path&&p.names.includes('PlaceList')))return;
  handle.patch(path,'PlaceList',base=>function(props){
    const panel=base.apply(this,arguments),view=props.view,slot=view?.slot;
    if(!live||!slot||view.closed||props.run?.viTri!==slot||!view.trangThai?.length)return panel;
    return safe('tranh sản nghiệp',()=>{
      const name=tt.game.holdingLine(slot);
      const line=name&&view.trangThai.find(s=>s===name||s===name+'.');
      if(!line||!qiCanVisitHolding(slot))return panel;
      const columns=panel.props.children,head=columns.find(el=>el?.props?.className==='hud-noi-trai');
      const parts=head?.props.children;
      if(!Array.isArray(parts))return panel;
      const scene=parts.find(el=>el?.props?.className==='hud-noi-ta');
      const row=text=>R.createElement('div',{key:line,className:'hud-phu',
          style:{display:'flex',alignItems:'center',gap:8,minWidth:0,flexShrink:0}},
        R.createElement('span',{style:{minWidth:0,overflowWrap:'anywhere',textWrap:'balance'}},text),
        R.createElement('button',{type:'button',className:'qi-holding-challenge',
          style:{flex:'none',minHeight:32,color:'var(--chu-do)'},onClick:()=>qiOpenHoldingChallenge(slot)},'Khiêu chiến'));
      let text;
      const next=parts.map(el=>{
        if(!scene||el!==scene)return el;
        const children=scene.props.children.map(child=>!Array.isArray(child)?child:
          child.filter(item=>{
            const rich=item?.props?.children;
            if(rich?.props?.text!==line)return true;
            text=rich;
            return false;
          }));
        return R.cloneElement(scene,{children});
      });
      if(scene&&!text)return panel;
      next.push(row(text||line));
      return R.cloneElement(panel,{children:columns.map(el=>el===head?R.cloneElement(head,{children:next}):el)});
    },panel);
  });
}

function qiOnSiteRival(ctx,key){
  const r=ctx.run,place=r.subPlace;
  if(!key||place?.kind!=='manor'||place.faction!==key||qiTerritoryBusy(r))return false;
  const info=tt.core['world/faction'].sectInfo(ctx,key);
  return !!info&&!info.guild&&info.slot===key&&info.home===r.viTri&&
    ['hao_toc','tieu_gia_toc','gia_toc','the_gia'].includes(info.tier);
}
function qiChallengeKinds(ctx){
  return ['clan','sect'].filter(kind=>qiTreasuryHead(ctx,kind));
}
// Called on a render path. Do not build a regional catalogue per card.
function qiCanChallenge(kind,foe){
  if(!live||!qiTerritoryOn||!foe)return false;
  return !!read(ctx=>{
    if(!qiOpponent(ctx,foe))return false;
    return kind?!!qiTreasuryHead(ctx,kind):qiOnSiteRival(ctx,foe)&&qiChallengeKinds(ctx).length>0;
  });
}
function qiOpenChallenge(kind,key,source){
  safe('khiêu chiến',()=>{
    if(!qiCanChallenge(kind,key))return;
    const available=kind?[kind]:read(qiChallengeKinds);
    if(!available?.length)return;
    qiOpenLand(available[0],{source,key,available});
  });
}
// Use the same overlapping-circle rule as the game map. A sect's
// influence does not convey ownership of individual clan manors.
function qiRivalSites(ctx,f){
  if(f.kind==='tribe')return qiTribeSites(ctx,f);
  const C=tt.core,H=C['world/holdings'],slots=new Set(),rows=[];
  const add=(id,type)=>{
    if(slots.has(id)||!ctx.world.slotById.has(id))return;
    if(id!==f.home&&!C['world/fog']?.isSlotRevealed?.(ctx,id))return;
    slots.add(id);
    rows.push({id,type,name:qiLandSite(ctx,id),grade:qiLandGrade(ctx,id)});
  };
  add(f.home,f.kind==='clan'?'Phủ đệ':'Tổng đàn');
  for(const b of H.liveBranches(ctx,f.key))add(b.slot,'Chi nhánh');
  if(f.kind==='sect'){
    const zones=C['world/territory_view']?.territoryZones?.(ctx)||[],z=zones.find(t=>t.key===f.key);
    if(z)for(const slot of C['admin/standing']?.domainTowns?.(ctx,f.key,{kind:f.kind})||[]){
      const p=ctx.world.slotById.get(slot);
      if(!p)continue;
      const d=Math.hypot(p.x-z.x,p.y-z.y);
      if(d>z.radius||zones.some(o=>{
        if(o===z)return false;
        const dist=Math.hypot(p.x-o.x,p.y-o.y);
        return dist<=o.radius&&dist<d;
      }))continue;
      add(slot,'Vùng ảnh hưởng');
    }
  }
  return rows;
}
// Filter on location, authority and time before doing the regional search.
// This code runs on place renders and never creates NPCs or writes a save.
function qiCupAtPlace(ctx,kind){
  const r=ctx.run;
  if(!live||!qiTerritoryOn||!r?.factionLive||r.active||r.tran||r.realmTrip||r.ketThuc)return;
  const own=qiTreasuryHead(ctx,kind);
  if(!own||own.st.war||tt.core.index.actBlock(ctx,own.key,own.st))return;
  const book=qiLandBook(ctx);
  if(!book||book.cupUntil>r.nam||book.contests.some(e=>e.key===own.key&&e.year+1>r.nam))return;
  const d=qiLandCatalog(ctx,kind,null,true);
  if(!d||d.why)return;
  const cup=qiRegionalCup(ctx,d);
  if(cup?.rivals?.length)return {d,cup};
}
function qiCupsAtPlace(ctx){
  return ['clan','sect'].map(kind=>qiCupAtPlace(ctx,kind)).filter(Boolean);
}
function qiSetupCupRow(handle){
  if(!qiTerritoryOn||!handle.addPlaceRow)return;
  handle.addPlaceRow((ctx,place)=>{
    if(place.closed||ctx.run?.viTri!==place.slot)return;
    return safe('lịch hội võ trong vùng',()=>{
      const events=qiCupsAtPlace(ctx);
      if(!events.length)return;
      const {d,cup}=events[0];
      const note=events.length>1?'Chọn gia tộc hoặc tông môn':d.name+' · '+cup.name;
      return [{key:'regional_cup',label:'Hội võ trong vùng',icon:'award',note,
        action:'regional_cup',args:{slot:place.slot,key:d.key,kind:d.kind}}];
    });
  });
  handle.addAction('regional_cup',(ctx,args)=>{
    const r=ctx.run,kind=args?.kind,slot=args?.slot;
    if(!ctx.readOnly&&slot&&slot===r?.viTri&&['clan','sect'].includes(kind)&&!qiTerritoryBusy(r)&&!r.active){
      // Open against the committed game state. Keep the caller's place open.
      const key=args.key,life=r.kiep,seed=r.seed;
      queueMicrotask(()=>safe('hội võ trong vùng',()=>{
        const entries=read(c=>c.run.kiep===life&&c.run.seed===seed&&c.run.viTri===slot&&qiCupsAtPlace(c));
        if(!entries||!entries.some(e=>e.d.kind===kind&&e.d.key===key))return;
        const keys=Object.fromEntries(entries.map(({d})=>[d.kind,d.key]));
        qiOpenLand(kind,{source:'cup',slot,keys,available:Object.keys(keys)});
      }));
    }
    return 'khong_tick';
  });
}

// Native ManorScreen binds digits to the original actions in render order.
// Insert the corresponding shortcut as well, so a challenge can never count
// as "Storm Manor". Leave the real actions and the manor view untouched.
function qiSetupManorChallenge(handle){
  if(!qiTerritoryOn)return;
  const R=tt.React,screen='hud/manor/ManorScreen',keys='hud/useNumberKeys';
  const has=(p,n)=>handle.patchable(p).some(row=>row.path===p&&row.names.includes(n));
  if(!has(screen,'ManorScreen')||!has(keys,'useNumberKeys'))return;
  let binding;
  handle.patch(keys,'useNumberKeys',base=>function(actions){
    if(!binding||actions.length!==binding.count)return base.apply(this,arguments);
    const copy=actions.slice();
    binding.keys=copy;
    return base.call(this,copy);
  });
  handle.patch(screen,'ManorScreen',base=>function(props){
    const v=props.view,foe=v?.faction;
    const at=live&&foe&&!v.guild&&!v.court&&!v.tribe?v.actions?.findIndex(a=>a.kind==='siege'):-1;
    if(!(at>=0)||!safe('điều kiện khiêu chiến tại phủ',()=>qiCanChallenge(null,foe)))return base.apply(this,arguments);
    const prev=binding,entry={count:v.actions.length};
    let tree;
    try{binding=entry;tree=base.apply(this,arguments)}
    finally{binding=prev}
    if(!entry.keys)return tree;
    return safe('mục khiêu chiến tại phủ',()=>{
      const open=()=>qiOpenChallenge(null,foe,'manor');
      let added=false;
      function insert(el){
        if(added||!el)return el;
        if(Array.isArray(el)){
          const children=el.map(insert);
          return added?children:el;
        }
        if(!R.isValidElement(el))return el;
        const children=el.props.children;
        if(el.type==='ol'&&Array.isArray(children)&&children.length===entry.count&&children[at]?.key===v.actions[at].id){
          const storm=children[at].props.children;
          if(storm?.type!=='button')return el;
          const icon=storm.props.children?.[0];
          const row=R.createElement('li',{key:'qi-challenge'},R.createElement('button',{type:'button',onClick:open},
            R.isValidElement(icon)?R.cloneElement(icon,{name:'diplomacy'}):null,' ',
            R.createElement('span',{className:'hud-noi-viec'},'Khiêu chiến')));
          const next=children.slice();
          next.splice(at,0,row);
          added=true;
          return R.cloneElement(el,{children:next});
        }
        const next=insert(children);
        return added?R.cloneElement(el,{children:next}):el;
      }
      const next=insert(tree);
      if(added)entry.keys.splice(at,0,open);
      return next;
    },tree);
  });
}

// Diplomacy's nearby-faction card owns its buttons. Resolve the acting
// faction from the displayed tab, including switches inside either ledger.
function qiSetupChallengeCards(handle){
  const path='hud/screens/admin/AdminDiplomacy';
  if(!qiTerritoryOn||!handle.patchable('hud/').some(p=>p.path===path&&p.names.includes('NearbyLine')))return;
  handle.patch(path,'NearbyLine',base=>function(props,...rest){
    const card=base.call(this,props,...rest),n=props?.n;
    if(!live||!card||!n?.key||props.clan==='tribe'||!Object.hasOwn(qiSeriesTier,n.tier))return card;
    return safe('khiêu chiến qua ngoại giao',()=>{
      const kind=props.clan?'clan':'sect';
      const columns=card.props.children;
      const bar=Array.isArray(columns)&&columns.find(c=>c?.props?.className?.split(' ').includes('dg-nut-hang'));
      if(!bar||!qiCanChallenge(kind,n.key))return card;
      // A blocked declaration (e.g. in-laws) need not prohibit a challenge.
      // The common menu rechecks place, cooldown, roster and treasury.
      const R=tt.React,Gate=tt.src['hud/screens/admin/DiplomacyDialogs']?.GateButton;
      const opts={key:'qi-challenge',className:'nut-nho qi-challenge',onClick:()=>qiOpenChallenge(kind,n.key,'diplomacy')};
      const action=Gate?R.createElement(Gate,{...opts,icon:'award'},'Khiêu chiến'):
        R.createElement('button',{...opts,type:'button'},'Khiêu chiến');
      const next=R.cloneElement(bar,{},bar.props.children,action);
      return R.cloneElement(card,{},...columns.map(c=>c===bar?next:c));
    },card);
  });
}

function qiTerritoryReady(handle){
  if(!qiTerritoryOn)return;
  handle.ui.addPanel({id:'territory',title:'Sổ thế lực',mount:root=>{
    let count=0;
    for(const kind of ['clan','sect']){
      const name=read(ctx=>{const x=qiTreasuryHead(ctx,kind);return x&&qiLandName(ctx,x.key)});
      if(name){count++;qiButton(root,name,()=>qiOpenLand(kind))}
    }
    if(!count)qiNode(root,'p','','Hãy làm Gia Chủ hoặc Tông Chủ trong một kiếp có Thế giới sống để tổ chức hội võ.');
  }});
  mod.log?.('Đã bật khiêu chiến giành lãnh thổ');
}
const qiLandStyle=`
dialog.qi-popup.qi-land{padding:10px 13px 14px;display:flex;flex-direction:column;overflow:hidden;height:min(740px,91dvh);width:min(448px,calc(100vw - 16px))}
.qi-land>.qi-popup-head{flex:none;border-bottom:1px solid #ae987c77;margin:0 0 6px}
.qi-land>.qi-popup-head+div,.qi-land .qt-body{display:flex;flex-direction:column;min-height:0;flex:1}
.qi-land .qt-body{font:inherit;font-size:calc(14.5px * var(--co-chu,1));line-height:1.36;color:#342f23;overflow-wrap:anywhere}
.qi-land .qt-list{overflow:auto;min-height:0;flex:1;overscroll-behavior:contain;scrollbar-width:thin;padding-right:2px}
.qi-land .qt-line,.qi-land button.qt-line{display:flex;align-items:center;justify-content:space-between;gap:7px;text-align:left;width:100%;border:0;border-bottom:1px solid #a18d6b6b;background:none;padding:8px 2px;line-height:1.32}
.qi-land .qt-line>span:first-child{min-width:0;flex:1}
.qi-land .qt-line>span:last-child{font-variant-numeric:tabular-nums;text-align:right;color:#266553;max-width:40%}
.qi-land .qt-line b,.qi-land .qt-heading{color:#77201a;font-weight:700}
.qi-land .qt-heading{padding:9px 0 3px;font-size:1.07em}
.qi-land .qt-note,.qi-land .qt-sub{font-size:.92em;color:#645b48;display:block}
.qi-land .qt-note{padding:5px 0}
.qi-land .qt-line span.qt-price{max-width:none;color:#80291f;text-align:left;margin-top:3px;font-variant-numeric:tabular-nums}
.qi-land .qt-bad{color:#8b2c1c;background:#b68f5c19;padding:6px 5px;font-size:.94em}
.qi-land .qt-good{padding:6px 1px;color:#165e49;font-weight:600}
.qi-land .qt-nav{display:flex;gap:4px;padding:4px 0;align-items:stretch}
.qi-land .qt-nav>*{flex:1;min-width:0}
.qi-land .qt-nav.qt-filters{flex-wrap:wrap}
.qi-land .qt-nav.qt-filters>*{flex:1 1 28%}
.qi-land .qt-body button,.qi-land .qt-input{font:inherit;color:inherit;white-space:normal;cursor:pointer;min-height:40px;box-sizing:border-box;touch-action:manipulation}
.qi-land .qt-body :is(.qt-btn,.qt-input){background:#fff9eac2;border:1px solid #9b8c72;padding:5px 6px;width:100%}
.qi-land .qt-body .qt-input{cursor:text;min-height:40px;font-size:16px;margin:4px 0}
.qi-land .qt-body .qt-btn[aria-pressed=true],.qi-land .qt-body .qt-run{color:#fff8e9;background:#84261f;border:1px solid #66211b;font-weight:bold}
.qi-land .qt-line[aria-pressed=true],.qi-land button.qt-line:hover{background:#21674f10}
.qi-land .qt-body button:disabled{opacity:.57;cursor:default}
.qi-land .qt-badge{text-align:center;font-size:.93em;color:#70462e;padding:5px 0;border-top:1px solid #a18d6b6b}
.qi-land .qt-body button:focus-visible{outline:2px solid #255d48;outline-offset:-2px}
@media(max-width:355px){.qi-land .qt-nav .qt-btn{font-size:.92em;padding-inline:3px}.qi-land .qt-body{font-size:calc(13.5px * var(--co-chu,1))}}
@media(max-height:490px){dialog.qi-popup.qi-land{height:96dvh;max-height:96dvh;padding-block:6px}.qi-land .qt-body button{min-height:34px}.qi-land .qt-nav{padding:1px 0}.qi-land .qt-body .qt-badge{padding:2px 0}}
`;
function qiOpenLand(kind,route=null){
  const fromCup=route?.source==='cup',visit=route?.source==='holding'?route.slot:null;
  const title=fromCup?'Hội võ trong vùng':route?'Khiêu chiến':'Sổ thế lực';
  safe('cửa sổ khiêu chiến',()=>qiModal(title,(host,dialog)=>{
    dialog.classList.add('qi-land');
    qiNode(host,'style','',qiLandStyle);
    const root=qiNode(host,'section','qt-body');
    const el=(p,cls,t)=>qiNode(p,'div','qt-'+cls,t);
    const button=(p,name,fn,active)=>{const b=qiButton(p,name,fn,'qt-btn');if(active!=null)b.setAttribute('aria-pressed',String(active));return b};
    const line=(p,name,note,value,fn)=>{
      const row=fn?qiButton(p,'',fn,'qt-line'):el(p,'line');
      const a=qiNode(row,'span');
      qiNode(a,'b','',name);
      if(note)qiNode(a,'span','qt-sub',note);
      qiNode(row,'span','',value);
      return row;
    };
    const sleep=()=>new Promise(resolve=>setTimeout(resolve,45));
    const scroll=()=>el(root,'list');
    const coins=n=>Number(n).toLocaleString('vi-VN');
    const incomeText=n=>Number(n).toLocaleString('vi-VN',{maximumFractionDigits:2});
    const tier=id=>qiRankName(tt.core.index.tierName(id)||'');
    const head=()=>el(root,'good',d.name+' · Linh tuyền '+d.grade);
    let d,q='',filter='Tất cả',tab='Đối thủ',savedOffset=0,savedLimit=30,busy=false;
    function sides(){
      if(route?.available?.length>1){
        const nav=el(root,'nav');
        for(const side of route.available){
          const name=read(ctx=>{const owner=qiTreasuryHead(ctx,side);return owner&&qiLandName(ctx,owner.key)});
          if(name)button(nav,name,()=>{kind=side;landing()},kind===side);
        }
      }
    }
    function landing(){
      if(!route)return main('Sản nghiệp');
      if(fromCup){
        const event=read(ctx=>ctx.run.viTri===route.slot&&qiCupAtPlace(ctx,kind));
        if(!event||event.d.key!==route.keys[kind])return retry('Hội võ trong vùng không còn diễn ra tại đây.');
        d=event.d;return regional(event.cup);
      }
      if(!qiCanChallenge(route.source==='manor'?null:kind,route.key))return retry('Không thể khiêu chiến ở đây nữa.');
      d=read(ctx=>qiLandCatalog(ctx,kind,route.key,false,visit));
      const rival=d?.rivals.find(v=>v.key===route.key);
      if(!rival)return retry('Thế lực này không còn khả dụng.');
      return detail(rival);
    }
    const retry=msg=>{busy=false;root.replaceChildren();el(root,'bad',msg);
      if(route)button(root,'Đóng',()=>dialog.close());else button(root,'Về sổ thế lực',()=>main())};
    function main(which=tab){
      tab=which;root.replaceChildren();
      d=read(ctx=>qiLandCatalog(ctx,kind));
      if(!d){el(root,'note','Hãy làm Gia Chủ hoặc Tông Chủ trong một kiếp có Thế giới sống để xem sổ thế lực.');return}
      head();
      if(!qiSpringsOn)el(root,'note','Vẫn hiển thị bậc linh tuyền. Hiệu ứng tăng tu vi đang tắt.');
      const nav=el(root,'nav');
      for(const label of ['Đối thủ','Sản nghiệp','Biên niên'])button(nav,label,()=>main(label),tab===label);
      if(tab==='Đối thủ')return rivals();
      const list=scroll();
      read(ctx=>{
        const H=tt.core['world/holdings'];
        const account=slot=>H.holdingName(ctx,slot);
        const loc=id=>qiLandSite(ctx,id);
        const who=id=>qiLandName(ctx,id);
        const detail=slot=>H.holdingKindName(H.holdingKindAt(ctx,slot))+' · Linh tuyền '+qiLandGrade(ctx,slot);
        if(tab==='Sản nghiệp'){
          el(list,'heading',d.site+' · '+tier(d.tier));
          el(list,'note','Đang giữ '+d.holds.length+' / '+d.cap+' · Chờ nhận '+d.pending.length+' · Ngân khố '+coins(d.coins));
          const income=tt.core['admin/holding'].holdingYields(ctx,d.key,ctx.run.admin[d.key]);
          for(const slot of d.holds){
            const yieldLine=income.find(i=>i.slot===slot);
            line(list,account(slot),detail(slot),yieldLine?coins(yieldLine.amount)+' / năm':'Đang giữ');
          }
          for(const slot of d.pending)line(list,account(slot),detail(slot),'Chờ nhận');
          el(list,'heading','Sản nghiệp vô chủ trong tầm');
          const free=H.claimTargets(ctx,d.key,d.pending);
          if(!free.length)el(list,'note','Không có sản nghiệp vô chủ gần trụ sở hoặc chi nhánh.');
          else{
            const why=tt.core['admin/holding'].claimBlock(ctx,d.key,ctx.run.admin[d.key],free[0].slot);
            el(list,why?'bad':'note',why||'Hãy nhận sản nghiệp như thường lệ trong mục quản lý.');
            for(const h of free)line(list,account(h.slot),detail(h.slot),'Vô chủ');
          }
          el(list,'heading','Quyền lập phủ');
          const grants=d.book?.grants.filter(g=>g.key===d.key&&g.until>d.year)||[];
          for(const g of grants){
            const valid=g.war||qiHostClan(ctx,g.slot)?.slot===g.foe;
            line(list,loc(g.slot),(g.war?'Chiến tranh · ':'Hội võ · ')+who(g.foe),valid?duration(g.until-d.year)+' nữa':'Đã đổi chủ');
          }
          if(!grants.length)el(list,'note','Muốn lập phủ ở trấn có chủ, hãy thắng gia tộc cai quản bằng hội võ hoặc chiến tranh. Ở thôn không cần thắng trận.');
          el(list,'note','Đến nơi rồi lập hoặc dời phủ như thường lệ. Quyền giành được qua hội võ mất hiệu lực khi gia tộc cai quản thay đổi. Quyền giành được qua chiến tranh vẫn còn dù nơi đó đổi chủ. Vẫn áp dụng phí dời phủ, giới hạn chỗ và các điều kiện khác.');
        }else{
          el(list,'heading','Năm '+Math.floor(d.year)+' · Kiếp '+ctx.run.kiep);
          const rows=d.book?.history.filter(e=>e.key===d.key||e.type==='holdingChanged'&&[e.from,e.to].includes(d.key))||[];
          el(list,'note','Ghi lại những sự kiện gần đây trong kiếp này. Sổ này không giúp ngươi giữ lại địa vị hay tài vật khi chuyển sinh.');
          if(!rows.length)el(list,'note','Lần hội võ, xuất chinh hay thay đổi lãnh thổ tiếp theo sẽ được ghi tại đây.');
          for(const e of rows){
            let label,description;
            if(e.type==='match'){
              label=who(e.foe)+' · '+e.wins+'–'+e.losses;
              description=e.stake==='cup'?'Hội võ trong vùng':e.stake==='friendly'?'Giao hữu':e.paid?'Mất '+coins(e.paid)+' linh thạch':e.stake==='settle'?'Quyền lập phủ · '+loc(e.home):'Giành được '+account(e.stake);
              if(e.stake==='cup')description=e.prize?'Hội võ · Nhận '+(ctx.content.items.get(e.prize)?.ten||e.prize):'Hội võ trong vùng · Bại trận';
            }else if(e.type==='holdingChanged'){
              label=account(e.slot);description=e.to===d.key?'Giành được':'Đã mất';
            }else if(e.type==='tierAscended'){
              label='Thăng bậc';description=tier(e.from)+' → '+tier(e.to);
            }else if(e.type==='factionFounded'){
              label='Thành lập';description=who(e.key);
            }else if(e.foe){
              label=who(e.foe);description=e.type==='warDeclared'?'Khởi binh':({win:'Thắng trận',lose:'Bại trận',peace:'Giảng hòa'}[e.result]||'Kết thúc chiến dịch')+(e.slot?' · '+loc(e.slot):'');
            }else{label='Dời trụ sở';description=loc(e.from)+' → '+loc(e.to)}
            line(list,label,description,Math.floor(e.year));
          }
        }
      });
    }
    function rivals(){
      const input=qiNode(root,'input','qt-input');input.type='search';input.placeholder='Tìm thế lực hoặc thôn trấn';input.setAttribute('aria-label',input.placeholder);input.value=q;
      const bar=el(root,'nav'),buttons=[];
      bar.classList.add('qt-filters');
      for(const option of ['Tất cả','Gia tộc','Tông môn',...(d.rivals.some(f=>f.kind==='tribe')?['Yêu tộc']:[]),'Đất đai',...(d.rivals.some(f=>f.court)?['Lập phủ']:[])])buttons.push(button(bar,option,()=>{filter=option;refresh()},option===filter));
      const list=scroll();
      function fill(){
        const match=qiNorm(q.trim());
        const rows=d.rivals.filter(f=>(filter==='Tất cả'||(filter==='Lập phủ'?f.space:filter==='Đất đai'?f.hold.length:filter==='Gia tộc'?f.kind==='clan':filter==='Yêu tộc'?f.kind==='tribe':f.kind==='sect'))&&(!match||qiNorm(f.name+' '+f.site).includes(match)));
        list.replaceChildren();
        if(d.why)el(list,'bad',d.why);
        el(list,'note',rows.length+' đối thủ đã biết · Gần nhất xếp trước');
        let pos=0;
        const more=()=>{
          const end=Math.min(savedLimit,rows.length);
          for(const f of rows.slice(pos,end)){
            line(list,f.name,f.site+(f.grade&&f.grade!=='–'?' · Linh tuyền '+f.grade:''),f.cooldown||f.hold.length+' nơi  ›',()=>{
              savedOffset=list.scrollTop;detail(f);
            });
          }
          pos=end;
          if(pos<rows.length){const btn=button(list,'Xem thêm · '+(rows.length-pos),()=>{btn.remove();savedLimit+=40;more()})}
        };
        more();list.scrollTop=savedOffset;
      }
      function refresh(){
        savedOffset=0;savedLimit=30;
        for(const b of buttons)b.setAttribute('aria-pressed',String(filter===b.textContent));
        fill();
      }
      input.oninput=()=>{q=input.value;refresh()};fill();
    }
    function regional(cup){
      root.replaceChildren();
      sides();
      const list=scroll();
      el(list,'heading',route.available?.length>1?'Giải thưởng · '+cup.name:d.name+' · '+cup.name);
      el(list,'note','Thắng sẽ nhận một nguyên liệu. Cứ 5 năm, gia tộc và tông môn dùng chung một lượt dự hội. Tham dự sẽ dùng lượt tranh đấu năm nay.');
      if(d.why)el(list,'bad',d.why);
      for(const r of cup.rivals){
        const b=line(list,r.name,r.site+' · '+tier(r.tier),'Đội hình  ›',()=>select(r,'cup',cup.name,cup));
        b.disabled=!!d.why;
      }
    }
    function atHolding(f){
      const data=read(ctx=>qiHoldingRival(ctx,visit)===f.key&&qiLandTerms(ctx,d,f,false));
      const h=data?.land?.find(x=>x.slot===visit);
      if(!h)return retry('Sản nghiệp đã đổi chủ.');
      root.replaceChildren();
      el(root,'heading',qiHoldingLabel(h));
      el(root,'note','Thuộc về '+f.name+' · '+tier(f.tier));
      sides();
      const list=scroll(),offer=data.terms.find(c=>c.stake===visit);
      el(list,'note',d.name+' · '+d.holds.length+' / '+d.cap+' sản nghiệp'+(d.pending.length?' · '+d.pending.length+' chờ nhận':''));
      const why=data.why||(!data.room?'Đã đủ số sản nghiệp cho phép, kể cả những nơi chờ nhận.':
        !offer?'Ngươi đang chờ tiếp quản nơi này.':!offer.cost?'Chưa thể xác định thu nhập.':
        d.coins<offer.cost?'Ngân khố còn thiếu '+coins(offer.cost-d.coins)+' linh thạch.':'');
      if(why)el(list,'bad',why);
      if(offer?.cost){
        line(list,'Thu nhập năm','Nếu thắng',incomeText(offer.yearly));
        line(list,'Phí bại trận','Thu nhập 10 năm',coins(offer.cost));
        line(list,'Ngân khố',d.name,coins(d.coins));
        el(list,'note','Thắng trận, sản nghiệp này sẽ thuộc về '+d.name+'. Nếu ngươi thua, '+f.name+' nhận '+coins(offer.cost)+' linh thạch.');
      }
      const choose=button(list,'Chọn đội hình  ›',()=>select(f,visit,offer.label,null,offer.cost));
      choose.disabled=!!why;
      choose.dataset.stake=visit;
      choose.classList.add('qt-run');
      const practice=button(list,'Giao hữu · Không đặt cược',()=>select(f,'friendly','Giao hữu'));
      practice.disabled=!!data.block;
      practice.style.marginTop='8px';
      el(list,'note','Giao hữu không giới hạn số trận và không làm đổi chủ sản nghiệp.');
    }
    function detail(f){
      if(visit)return atHolding(f);
      const data=read(ctx=>({terms:qiLandTerms(ctx,d,f,!route),sites:qiRivalSites(ctx,f),
        writ:qiHasWrit(ctx,d.key,f.key,f.home),year:ctx.run.nam}));
      if(!data)return retry('Không còn khả dụng.');
      const {terms,sites,writ,year}=data;
      root.replaceChildren();
      if(!route)button(root,'‹  Đối thủ',()=>main('Đối thủ'));
      const title=el(root,'heading',f.name+' · '+tier(f.tier));
      title.style.paddingTop='2px';
      sides();
      const list=scroll();
      if(terms.block)el(list,'bad',terms.block);
      else if(terms.why)el(list,'note',terms.why);
      const paid=terms.terms.length>0;
      el(list,'note',d.name+' · '+d.holds.length+' / '+d.cap+' sản nghiệp'+(d.pending.length?' · '+d.pending.length+' chờ nhận':''));
      if(paid)el(list,'note','Ngân khố · '+coins(d.coins)+' linh thạch. Nếu ngươi thua, '+f.name+' sẽ nhận khoản phí ghi bên dưới.');
      const choice=(name,info,value,stake)=>{
        const c=stake&&terms.terms.find(row=>row.stake===stake);
        const b=line(list,name,info,value,c?()=>select(f,c.stake,c.label,null,c.cost):null);
        if(c){
          const short=c.cost>d.coins;
          const price=c.cost?'Thua mất · '+coins(c.cost)+' linh thạch':'Chưa rõ chi phí';
          const text=price+(short?' · Thiếu '+coins(c.cost-d.coins):'');
          qiNode(b.firstChild,'span','qt-sub qt-price',text);
          b.disabled=!!terms.why||!c.cost||short;
          b.dataset.stake=c.stake;
          b.setAttribute('aria-label',name+' · '+value+' · '+text);
        }
      };
      el(list,'heading','Sản nghiệp · '+terms.land.length);
      if(!terms.land.length)el(list,'note','Không có sản nghiệp.');
      if(terms.land.length&&!terms.room)el(list,'note','Đã đủ số sản nghiệp cho phép, kể cả những nơi chờ nhận.');
      for(const h of terms.land){
        const open=terms.terms.some(x=>x.stake===h.slot);
        choice(h.name,(h.name.startsWith(h.kind+' ')?'':h.kind+' · ')+'Linh tuyền '+h.grade,open?'Tranh  ›':d.pending.includes(h.slot)?'Chờ nhận':'Đã đầy',h.slot);
      }
      el(list,'heading','Lãnh thổ · '+sites.length);
      for(const site of sites){
        const seat=site.id===f.home;
        const canSettle=seat&&terms.charter&&!writ;
        choice(site.name,site.type+(site.grade&&site.grade!=='–'?' · Linh tuyền '+site.grade:''),
          canSettle?'Lập phủ  ›':seat&&writ?duration(writ.until-year)+' nữa':seat&&f.court&&!f.space?'Hết chỗ':'',canSettle?'settle':null);
      }
      if(terms.charter&&!writ)el(list,'note','Thắng trận sẽ giành quyền lập phủ tại đây trong mười năm. Vẫn áp dụng phí dời phủ và giới hạn chỗ.');
      else if(writ)el(list,'note','Đã có quyền lập phủ. Hãy đến nơi rồi lập hoặc dời phủ như thường lệ.');
      else if(f.court&&!f.space)el(list,'note','Cần có chỗ trống hoặc chi nhánh của ngươi có thể sáp nhập.');
      else if(f.kind==='tribe')el(list,'note','Không thể giành tộc đình hay doanh trại qua hội võ.');
      else if(f.kind==='sect')el(list,'note','Vùng ảnh hưởng của tông môn không trao quyền lập phủ.');
      else if(f.home!==d.home)el(list,'note',kind==='sect'&&read(ctx=>!!qiTreasuryHead(ctx,'clan'))?'Hãy chọn gia tộc của ngươi để tranh quyền lập phủ.':'Không thể giành quyền lập phủ từ phủ đệ này.');
      if(!qiSpringsOn)el(list,'note','Vẫn hiển thị bậc linh tuyền. Hiệu ứng tăng tu vi đang tắt.');
      const friendly=button(list,'Giao hữu · Không đặt cược',()=>select(f,'friendly','Giao hữu'));
      friendly.style.marginTop='9px';friendly.disabled=!!terms.block;
      el(list,'note','Giao hữu không giới hạn số trận. Mỗi thế lực được tranh đấu một lần mỗi năm và phải chờ 5 năm mới được tranh đấu lại với cùng đối thủ.');
      if(route)return;
      el(list,'heading','Chiến dịch');
      if(terms.war)el(list,'note',terms.war);
      else if(terms.warPlan){
        const w=terms.warPlan;
        line(list,'Tuyên chiến',w.pretextName,coins(w.cost));
        line(list,'Quân phí',w.years+' năm',coins(w.upkeep)+' / năm');
        if(w.noPretext)el(list,'bad','Không có cớ khai chiến · Mất uy danh '+w.noPretext.prestige+'. Đồng minh có thể rời bỏ ngươi.');
        if(w.wordText)el(list,'note',w.wordText);
        const reason=read(ctx=>qiTerritoryBusy(ctx.run)?'Hãy kết thúc cuộc gặp trước.':tt.core.index.actBlock(ctx,d.key,ctx.run.admin[d.key]))||w.block;
        if(reason)el(list,'bad',reason);
        else if(typeof tt.game.adminDeclareWar==='function')button(list,'Xem trước khi tuyên chiến',()=>reviewWar(f,w));
      }
    }
    function reviewWar(f,w){
      root.replaceChildren();button(root,'‹  '+f.name,()=>detail(f));
      const list=scroll(),snapshot=tt.state().run;
      el(list,'heading','Tuyên chiến với '+f.name);
      el(list,'note','Đây là chiến dịch thực sự. Người của ngươi có thể tử trận và sản nghiệp có thể bị chiếm.');
      line(list,d.name,'Tuyên chiến',coins(w.cost));
      line(list,'Quân phí',w.years+' năm',coins(w.upkeep)+' / năm');
      el(list,'note',w.pretextName+' · '+w.wordText);
      if(w.noPretext){
        el(list,'bad','Tuyên chiến vô cớ sẽ mất '+w.noPretext.prestige+' uy danh. Danh tiếng của ngươi cũng có thể bị ảnh hưởng.');
        if(w.noPretext.deserters?.length)el(list,'note','Có thể đào ngũ · '+w.noPretext.deserters.join(', '));
      }
      for(const [side,title] of [['mine','Đồng minh của ta'],['foe','Đồng minh của địch']])el(list,'note',title+' · '+(w.helpers?.[side]?.join(', ')||'Không có'));
      if(f.court)el(list,'note','Thắng trận mở quyền lập phủ trong mười năm. Vẫn cần chỗ trống hoặc chi nhánh của ngươi.');
      const nav=el(root,'nav');
      button(nav,'Hủy',()=>detail(f));
      const yes=button(nav,'Tuyên chiến',()=>{
        if(busy)return;
        const valid=tt.state().run===snapshot&&read(ctx=>{
          const latest=qiLandCatalog(ctx,kind),other=latest?.rivals.find(a=>a.key===f.key);
          if(!other||latest.key!==d.key||qiTerritoryBusy(ctx.run)||tt.core.index.actBlock(ctx,d.key,ctx.run.admin[d.key]))return false;
          const t=qiLandTerms(ctx,latest,other);
          return !t.war&&t.warPlan&&!t.warPlan.block&&JSON.stringify(t.warPlan)===JSON.stringify(w);
        });
        if(!valid)return retry('Tình thế đã thay đổi. Hãy xem lại điều kiện tuyên chiến.');
        busy=true;yes.disabled=true;
        tt.game.adminDeclareWar(f.key,kind==='clan');
        if(tt.state().run?.admin?.[d.key]?.war?.foe===f.key)dialog.close();
        else retry('Không thể tuyên chiến.');
      });
      yes.classList.add('qt-run');
    }
    async function select(f,stake,label,cup,bond=0){
      if(busy)return;busy=true;root.replaceChildren();el(root,'good','Đang tập hợp hai đội…');
      await sleep();if(!dialog.open)return;
      try{
        const snapshot=tt.state().run,draw=read(ctx=>qiMakeDraw(ctx,d,f));
        busy=false;
        if(!draw||draw.why){
          root.replaceChildren();el(root,'bad',draw?.why||'Không thể tải danh sách xuất trận.');
          if(route)button(root,'‹  Quay lại',landing);else button(root,'‹  Đối thủ',()=>main('Đối thủ'));return;
        }
        const {pool,other,slots,budget}=draw,team=[...draw.team];
        root.replaceChildren();
        button(root,'‹  '+(cup?'Hội võ trong vùng':f.name),()=>cup?regional(cup):detail(f));
        const bar=el(root,'nav'),count=el(root,'good'),list=scroll(),risk=el(root,'badge');
        const run=button(root,'',()=>start(f,stake,label,draw,snapshot,cup?.item,bond));run.classList.add('qt-run');
        let side=0;
        const ours=button(bar,'Đội ta',()=>{side=0;paint()}),theirs=button(bar,'Đối thủ',()=>{side=1;paint()});
        button(bar,'Tự động xếp',()=>{side=0;draw.team=[...team];paint()});
        const paint=()=>{
          ours.setAttribute('aria-pressed',String(!side));theirs.setAttribute('aria-pressed',String(!!side));
          const keep=list.scrollTop;list.replaceChildren();
          const picks=side?other:draw.team,used=picks.reduce((a,u)=>a+u.cost,0);
          count.textContent=picks.length+' / '+slots+' người   ·   '+used+' / '+budget+' điểm';
          run.disabled=!qiDrawValid(draw);run.textContent='Đấu '+slots+' trận';
          risk.textContent=cup?'Hội võ trong vùng · '+cup.name+' · Cứ 5 năm một lượt':stake==='friendly'?'Giao hữu · Không đặt cược':label+' · Mất '+coins(bond)+' linh thạch nếu thua';
          el(list,'note',side?'Người cùng số thứ tự ở hai đội sẽ giao đấu với nhau.':'Chạm để thêm hoặc bỏ một người. Đội trưởng đấu trước và không tốn điểm.');
          for(const unit of side?other:pool){
            const num=picks.indexOf(unit),chosen=num!==-1;
            const toggle=()=>{
              if(chosen)picks.splice(num,1);else picks.push(unit);paint();
            };
            const row=line(list,(chosen?num+1+'. ':'')+unit.name,unit.realmName,unit.cost?unit.cost+' điểm'+(chosen?'  ✓':''):'Đội trưởng',!side&&unit.cost?toggle:null);
            if(row.tagName==='BUTTON'){
              row.setAttribute('aria-pressed',String(chosen));
              row.disabled=!chosen&&(picks.length>=slots||used+unit.cost>budget);
            }
          }
          list.scrollTop=keep;
        };
        paint();
      }catch(e){safe('xếp đội hội võ',()=>{throw e});retry('Không thể lập đội hình cho hai bên.')}
    }
    async function start(f,stake,label,draw,snapshot,prize,bond){
      if(busy||!qiDrawValid(draw))return;
      if(tt.state().run!==snapshot)return retry('Tình thế đã thay đổi. Hãy chọn lại đội hình.');
      busy=true;
      root.replaceChildren();
      const status=el(root,'good','Đang chuẩn bị võ đài…'),list=scroll();
      el(list,'note',d.name+' · '+f.name);
      const stamp=[d.book.world,d.key,f.key,d.book.life,Math.floor(d.year)].join('|');
      const bouts=[];
      try{
        for(let i=0;i<draw.slots;i++){
          status.textContent='Đang đấu trận '+(i+1)+' / '+draw.slots+'…';
          await sleep();
          if(!dialog.open)return;
          if(tt.state().run!==snapshot)return retry('Tình thế đã thay đổi. Không ghi nhận kết quả.');
          const a=draw.team[i],b=draw.other[i],result=qiTeamDuel(draw.copy,a.id,b.id,stamp+'|'+i);
          if(!result)return retry('Trận đấu bị gián đoạn. Không ghi nhận kết quả.');
          bouts.push({a,b,won:result.winner===a.id,rounds:result.rounds});
        }
        const wins=bouts.filter(i=>i.won).length,won=wins>draw.slots/2;
        const outcome=prize?(won?'Giành được '+label:'Hội võ trong vùng · Không có thưởng'):stake==='friendly'?'Giao hữu · Không đặt cược':won?(stake==='settle'?'Quyền lập phủ · '+f.site+' · 10 năm':'Giành được '+label):'Đã trả '+coins(bond)+' linh thạch cho '+f.name;
        if(!dialog.open||tt.state().run!==snapshot)return retry('Tình thế đã thay đổi. Không ghi nhận kết quả.');
        qiResultMessage=null;
        qiResultTicket={draw,wins,outcome,stake,prize,kind,visit,key:d.key,foe:f.key,home:f.home,bond,year:d.year,
          life:d.book.life,world:d.book.world,seed:d.book.seed,seq:d.book.sequence};
        const response=tt.game.modAction(ID,'settle_series',{});
        if(!response?.ok||qiResultMessage!=='')return retry(qiResultMessage||response?.reason||'Không thể ghi nhận hội võ này.');
        busy=false;
        status.textContent=(won?'Thắng trận':'Bại trận')+'  ·  '+wins+' – '+(draw.slots-wins);
        el(list,won?'good':'bad',outcome);
        for(const i of bouts)line(list,i.a.name+' đấu với '+i.b.name,i.rounds+(i.rounds===1?' lượt':' lượt'),i.won?'Thắng':'Thua');
        el(list,'note',stake==='friendly'?'Không ai bị thương. Không phải chờ đấu lại và không ảnh hưởng lịch tranh đấu.':'Không ai bị thương. Sau 5 năm mới có thể tranh đấu lại với đối thủ này.');
        if(route){
          const actions=el(root,'nav');
          if(stake==='friendly')button(actions,'Khiêu chiến tiếp',landing);
          button(actions,'Xong',()=>dialog.close());
          return;
        }
        const nav=el(root,'nav');
        button(nav,'Sản nghiệp',()=>main('Sản nghiệp'));button(nav,'Biên niên',()=>main('Biên niên'));
      }catch(e){safe('kết quả hội võ',()=>{throw e});retry('Chưa thể kết thúc loạt trận. Hãy xem mục Biên niên.')}
      finally{qiResultTicket=null;busy=false}
    }
    landing();
  }));
}

function bedBonus(ctx,slot) {
  if (!gardens || !slot || !ctx?.run) return 0;
  const lib=tt.core.index;
  const cave=ownedCave(ctx,slot,lib);
  if (!cave) return 0;
  // The planting picker passes a smaller context than the planting action.
  const full=ctx.world?ctx:(live?{...tt.game.env,...ctx}:null);
  if (!full?.world) return 0;
  const qi=lib.linhKhiTai(full,slot);
  return growthBonus(caveStars(cave.heSo * qi.heSo));
}
// Read-only suitability hints. The general item tier is not a minimum
// cultivation level. Use the rule for each action, including difficulty.
function qiPillRealm(it,battleOnly=false){
  if(it?.loai!=='dan_duoc')return;
  const L=tt.core.index,nv=tt.state()?.run?.nhanVat,now=nv?.canhGioi;
  const max=L.CANH_GIOI_MAX??L.CANH_GIOI.length-1;
  const name=r=>L.canhGioi(r).ten;
  const cap=test=>{for(let r=max;r>=0;--r)if(test(r))return r;return -1};
  const hint=(title,note='',state='any')=>({title,note,state});
  const exact=(r,use,title=name(r),condition='')=>{
    const state=now==null?'any':now<r?'future':now>r?'past':condition?'blocked':'match';
    const status={future:'Chưa đạt cảnh giới này',past:'Đã vượt cảnh giới này',match:'Đúng cảnh giới hiện tại',blocked:condition}[state];
    return hint(title,[use,status].filter(Boolean).join(' · '),state);
  };
  const range=r=>r===max?'Mọi cảnh giới':r===0?name(0):'Đến '+name(r);
  const transition=r=>name(r-1)+' → '+name(r);
  const aid=it.dot_pha;
  if(Number.isInteger(it.tu_luyen?.canh_gioi))
    return exact(it.tu_luyen.canh_gioi,'Bế quan');
  if(Number.isInteger(aid?.canh_gioi))
    return exact(aid.canh_gioi-1,'Đột phá',transition(aid.canh_gioi));
  if(aid){
    // A calming pill can still ease Heart Demon one barrier after its
    // bonus ends. Ask the game about both effects independently.
    const fits=r=>r>0&&!L.breakthroughPillBlockReason(it,r);
    const limit=cap(fits);
    const last=aid.ti_le?cap(r=>fits(r)&&L.pillRateApplies(it,r)):limit;
    if(last<1)return hint('Không dùng được cho lần đột phá nào','','blocked');
    const calm=limit>last&&aid.tam_ma&&(!nv||L.pathOf?.(nv)!=='ta');
    const extra=calm?name(limit)+' · Chỉ giảm tâm ma':'';
    const aim=last===max?'Mọi lần đột phá':(aid.ti_le?'Tăng tỉ lệ đột phá đến ':'Hỗ trợ đột phá đến ')+name(last);
    const grade=aid.pham&&!aid.ti_le?'Tăng phẩm chất từ '+name(2):'';
    const past=now!=null&&now>=(calm?limit:last);
    return hint(aim,extra||grade,past?'past':now===last&&calm?'future':'any');
  }
  const effects=it.dung??[];
  for(const d of effects){
    const cell=d.unlock_cell??d.heal_cell;
    if(cell&&L.vungCuaBac){
      const limit=cell.chung?max:L.vungCuaBac(cell.bac??1);
      return hint('Mọi cảnh giới',limit===max?'Mọi vùng kinh mạch':'Ô kinh mạch đến bậc '+name(limit));
    }
    const gate=d.pha_binh_canh?.canh_gioi,nurture=d.duong_pham?.canh_gioi,scar=d.heal_breakthrough_scar;
    if(Number.isInteger(gate))return exact(gate,'Bình cảnh');
    if(Number.isInteger(scar))return exact(scar-1,'Sau khi đột phá lên '+name(scar)+' thất bại');
    if(Number.isInteger(nurture)){
      const blocked=now===nurture&&L.nurtureBlockReason?.(nv,nurture);
      const why=blocked?(nv.nurturedRealms?.includes(nurture)?'Đã dùng':'Đã đạt Thượng phẩm trở lên'):'';
      return exact(nurture,'Chỉ dùng cho Hạ phẩm hoặc Trung phẩm',name(nurture),why);
    }
  }
  const wounds=!battleOnly&&effects.some(d=>d.heal>0);
  const note=[];
  if(it.tran){
    // Battle rank is 4 * major realm + minor stage. MINOR_REALM_STEP
    // is a scaling coefficient, unrelated to the number of stages.
    const full=cap(r=>L.heSoPhamPhu(it,{bac:4*r})>=1);
    const power=full<0?'Trong trận · Giảm hiệu lực ở mọi cảnh giới':
      full===max?'Trong trận · Đủ hiệu lực ở mọi cảnh giới':'Trong trận · Giảm hiệu lực khi vượt '+name(full);
    note.push(power);
  }
  if(wounds){
    const end=cap(r=>!L.healTooWeak({canhGioi:r},it));
    if(effects.some(d=>d.tho_nguyen))note.push('Tăng thọ nguyên ở mọi cảnh giới');
    if(end===max)return hint('Mọi cảnh giới',note.join(' · '));
    return hint('Trị thương · '+range(end),note.join(' · '),now>end?'past':'any');
  }
  return hint('Mọi cảnh giới',note.join(' · '));
}
function qiPillBanner(it){
  if(!live||it?.loai!=='dan_duoc')return null;
  return safe('cảnh giới dùng đan',()=>{
    const h=tt.React.createElement,info=qiPillRealm(it);
    return h('div',{key:'qi-pill-realm',className:'qi-pill-realm','data-fit':info.state},
      h('span',{className:'qi-pill-label'},'Cảnh giới · '),h('strong',null,info.title),
      info.note&&h('div',{className:'qi-pill-note'},info.note));
  },null);
}
function setupPillRealms(handle){
  const files=handle.patchable('hud/');
  const has=(path,name)=>files.some(f=>f.path===path&&f.names?.includes(name));
  // Generic cards include vendors, the Apothecary and expanded recipes.
  // The character's pouch renders a different full-size item panel.
  for(const [path,name] of [['hud/ui/ItemCard','ItemCard'],['hud/screens/character/ItemInfo','ThongTinVat']]){
    if(!has(path,name))continue;
    handle.patch(path,name,original=>function(props,...args){
      const tree=original.call(this,props,...args);
      if(!live||!tree||!props?.it)return tree;
      const kind=props.it.loai;
      if(kind!=='dan_duoc'&&kind!=='cong_phap'&&kind!=='phap_khi')return tree;
      return safe('gợi ý trên thẻ vật phẩm',()=>{
        const children=tree.props.children,line=kind==='dan_duoc'?qiPillBanner(props.it):qiLayoutBanner(props.it);
        if(!line||!Array.isArray(children))return tree;
        // Older versions have a floating icon and several header rows.
        const legacy=children.findIndex(c=>c?.props?.className==='bnv-tt-dong');
        const pos=legacy>=0?legacy+1:1;
        return tt.React.cloneElement(tree,{},...children.slice(0,pos),line,...children.slice(pos));
      },tree);
    });
  }
  // Show the output's limits before buying or studying a recipe.
  // The expanded result supplies its own full card, so never add two.
  const cards='hud/ui/ItemCard';
  if(has(cards,'RecipeProduct'))handle.patch(cards,'RecipeProduct',original=>function(props,...args){
    const tree=original.call(this,props,...args);
    if(!tree||!live||!props?.it?.day)return tree;
    return safe('cảnh giới của thành phẩm',()=>{
      const rows=tree.props.children;
      if(!Array.isArray(rows)||rows.some(x=>x?.props?.className==='ui-recipe-product'))return tree;
      const dp=tt.content.donPhuong.get(props.it.day);
      const line=dp&&qiPillBanner(tt.content.items.get(dp.ra));
      if(!line)return tree;
      const index=rows.findIndex(x=>x?.props?.className==='ui-recipe-ra');
      const at=index>=0?index+1:rows.length;
      return tt.React.cloneElement(tree,{},...rows.slice(0,at),line,...rows.slice(at));
    },tree);
  });
  const battle='hud/combat_info';
  if(has(battle,'combatItemInfo'))handle.patch(battle,'combatItemInfo',original=>function(ctx,it,...args){
    const rows=original.call(this,ctx,it,...args);
    if(!live||it?.loai!=='dan_duoc'||!Array.isArray(rows))return rows;
    return safe('đan dược chiến đấu',()=>{
      const {title,note}=qiPillRealm(it,true);
      return [['Cảnh giới',title,note].filter(Boolean).join(' · '),...rows];
    },rows);
  });
}

// The commission picker already creates one native item card per pill.
// Its long-press tooltip is unavailable on touch-only devices. Put the
// selected card in the same dialog, leaving selection and payment native.
function setupApothecary(handle){
  const screen='hud/screens/admin/AdminTrade';
  if(!handle.patchable('hud/').some(f=>f.path===screen&&f.names?.includes('CommissionDialog')))return;
  handle.patch(screen,'CommissionDialog',original=>function(props,...args){
    const dialog=original.call(this,props,...args);
    if(!live||props?.s?.line!=='field'||!dialog)return dialog;
    return safe('thẻ đan dược ở hiệu thuốc',()=>{
      const R=tt.React,h=R.createElement,grid=dialog.props.children;
      const entries=grid?.props?.entries;
      if(!Array.isArray(entries)||!entries.length)return dialog;
      const entry=entries.find(el=>el.key===grid.props.selectedKey);
      const card=entry?.tip;
      if(entry&&!R.isValidElement(card))return dialog;
      const details=entry?h('section',{key:entry.key,className:'qi-pill-preview',
        'aria-label':entry.item.ten,tabIndex:0},card)
        :h('div',{className:'hud-phu qi-pill-help'},'Chạm vào đan dược để xem công dụng trước khi đặt luyện.');
      return R.cloneElement(dialog,{className:(dialog.props.className||'')+' qi-apothecary'},
        grid,h('div',{className:'qi-pill-info','aria-live':'polite'},details));
    },dialog);
  });
}

// Use the game's own upgrade quote for the button, confirmation, balance
// checks and payment. Never alter a save, a storage price or a realm gate.
let qiBedPrices=false,qiCaveExpansion=false;
function setupBedPrices(handle){
  const prices=handle.options?.balanced_beds===true;
  const expansion=handle.options?.cave_expansion===true;
  if(!prices&&!expansion)return;
  const path='core/progress/dong_phu';
  if(!handle.patchable('core/').some(f=>f.path===path&&f.names?.includes('upgradeCost'))){
    handle.log?.('Không thể mở rộng động phủ hay điều chỉnh giá luống. Giữ nguyên quy tắc của trò chơi.');
    return;
  }
  // The same native quote feeds the field button, validation and payment.
  // Never shrink an existing field or change tending, planting or storage.
  handle.patch(path,'upgradeCost',base=>function(kind,dp,...args){
    const quote=base.call(this,kind,dp,...args);
    if(kind!=='field'||!quote)return quote;
    if(qiCaveExpansion&&dp&&dp.seatTier===undefined&&
        tt.core.index.fieldBeds(dp)+quote.add>5)return undefined;
    if(!prices||quote.add!==1)return quote;
    const level=dp?.fieldLevel??0;
    if(!Number.isSafeInteger(level)||level<0)return quote;
    const cost=750*(level+1);
    return cost<quote.cost?{...quote,cost}:quote;
  });
  qiBedPrices=prices;
  if(prices)handle.log?.('Đã điều chỉnh giá luống · Mỗi luống tiếp theo tăng thêm 750 linh thạch');
  if(expansion&&typeof tt.core.index.fieldBeds==='function'){
    // Leave native ownership, map restrictions and any custom realms alone.
    const limits=[1,2,3,4,5,6];
    handle.setBalance(Object.fromEntries(limits.map((n,i)=>['cultivation.CAVE_DWELLINGS_MAX.'+i,n])));
    qiCaveExpansion=true;
    handle.log?.('Đã bật mở rộng động phủ riêng · Mỗi cảnh giới thêm một động phủ · Năm luống mỗi động phủ');
  }
}

function setupGardens(handle) {
  if (handle.options?.herb_growth !== true) return;
  // The original cave fields predate Mountain Estate and its automatic
  // replanting. Only manual planting is required. Resolve each hook separately.
  const files=handle.patchable('core/');
  const beds='core/progress/dong_phu';
  function locate(name,preferred=beds) {
    const matches=files.filter(f=>f.names?.includes(name));
    return matches.find(f=>f.path===preferred)?.path ?? (matches.length===1?matches[0].path:null);
  }
  const sow=locate('gieoLinhDien'), clock=locate('sowYears'), picker=locate('sowYearsAt');
  const estate=locate('tendSeatField','core/progress/estate');
  if(!sow) throw new Error('Thiếu hàm gieo trồng thủ công (gieoLinhDien). Tốc độ sinh trưởng giữ nguyên.');

  // A scope supplies the slot to the base-year calculation. Auto-tending
  // must use the field being tended, even if the player is somewhere else.
  let frame;
  function scope(path,name) {
    handle.patch(path,name,original=>function(ctx,...args){
      const manual=name==='gieoLinhDien';
      const slot=manual?ctx?.run?.viTri:args[0];
      const parent=frame;
      const current={ctx,slot,scaled:false};
      const before=manual && gardens ? safe('tra cứu linh điền',()=>{
        const plots=ownedCave(ctx,slot,tt.core.index)?.linhDien;
        return Array.isArray(plots) ? plots.length : undefined;
      }) : undefined;
      frame=current;
      let result;
      try { result=original.call(this,ctx,...args); }
      finally { frame=parent; }
      // Some builds calculate maturity inline. Only touch the single new
      // matching crop, and only if the duration hook wasn't used.
      if (manual && !current.scaled && !result && before!==undefined) {
        safe('trồng cây mới',()=>{
          const plots=ownedCave(ctx,slot,tt.core.index)?.linhDien;
          if (!Array.isArray(plots) || plots.length!==before+1) return;
          const bed=plots[before], now=ctx.run.nam;
          if (!bed || bed.item!==args[0] || !Number.isFinite(now) ||
              !Number.isFinite(bed.chinNam) || bed.chinNam<=now ||
              (bed.sownAt!=null && bed.sownAt!==now)) return;
          const bonus=bedBonus(ctx,slot);
          if (bonus) bed.chinNam=now+(bed.chinNam-now)/(1+bonus/100);
        });
      }
      return result;
    });
  }
  scope(sow,'gieoLinhDien');
  gardens=true;
  // Scale the base duration before arrays. When the base helper doesn't
  // exist, retain the original picker and only report the percentage.
  const useClock=clock && safe('thời gian gieo trồng',()=>{
    handle.patch(clock,'sowYears',original=>function(ctx,...args){
      const years=original.call(this,ctx,...args);
      if (!frame || frame.ctx!==ctx || !(years>0 && Number.isFinite(years))) return years;
      const bonus=safe('tốc độ sinh trưởng',()=>bedBonus(ctx,frame.slot),0);
      if (!bonus) return years;
      frame.scaled=true;
      return years/(1+bonus/100);
    });
    return true;
  },false);
  if(useClock && picker) timedPreview=safe('xem trước gieo trồng',()=>{
    scope(picker,'sowYearsAt');
    return true;
  },false);
  if(useClock && estate) safe('gieo trồng ở Sơn trang',()=>scope(estate,'tendSeatField'));
  handle.log?.('Đã tăng tốc sinh trưởng của linh dược trong động phủ · '+(useClock?'thời gian sinh trưởng':'luống mới trong động phủ')+' · 4★ +10%, 5★ +25%');
}
// Keep the original per-life settings. The optional third column contains
// explicit supply orders. An old gathering switch never authorizes spending.
const orderStorage=ID+'.tending.1';
const zones=['pond','coop','brew'];
const orderKey=(run,slot,dp)=>JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,slot,dp.namLap]);
let orders=new Map(), estateUI=false;
// Row order belongs to one character and estate. Save it in the same
// transaction as other orders, but do not activate automation for sorting.
let qiPriorities=new Map();
const qiZoneRows=()=>({pond:[],coop:[],brew:[]});
const blankPlan=()=>({zones:[],crops:[],vessels:[],targets:[],cropMode:'stock',priority:[],goals:qiZoneRows(),ranks:qiZoneRows(),brewFrom:0});
function qiPriority(place,zone='field'){
  return (qiPriorities.get(place)?.[zone]||[]).slice();
}
function qiGoalList(values){
  const unique=new Map();
  if(Array.isArray(values))for(const p of values){
    if(typeof p?.id!=='string'||!p.id||unique.has(p.id)||!Number.isSafeInteger(p.count)||p.count<=0)continue;
    unique.set(p.id,{id:p.id,count:p.count});
  }
  return [...unique.values()];
}
function qiOrderedIds(incoming,previous,targets){
  // Leave an absent herb its position if its last copy has been used.
  // Only rows visible at the time of the edit take part in that move.
  const known=new Set(Array.isArray(incoming)?incoming.filter(id=>typeof id==='string'&&id):[]);
  const ranked=[...known],ids=new Set();
  let index=0;
  for(const id of previous)ids.add(known.has(id)?ranked[index++]:id);
  for(;index<ranked.length;index++)ids.add(ranked[index]);
  for(const {id} of targets)ids.add(id);
  return [...ids];
}
function qiRankOrder(plan,previous={}){
  function rows(incoming,order,zone){
    const targets=qiGoalList(incoming);
    const priority=qiOrderedIds(order,previous[zone]||[],targets);
    const byId=new Map(targets.map(t=>[t.id,t]));
    return [priority,priority.map(id=>byId.get(id)).filter(Boolean)];
  }
  [plan.priority,plan.targets]=rows(plan.targets,plan.priority,'field');
  const ranks=qiZoneRows(),goals=qiZoneRows();
  for(const zone of zones)[ranks[zone],goals[zone]]=rows(plan.goals?.[zone],plan.ranks?.[zone],zone);
  plan.goals=goals;
  plan.ranks=ranks;
  return {field:plan.priority,...ranks};
}
function qiRememberOrder(next,priorities,key,plan){
  const order=qiRankOrder(plan,priorities.get(key));
  if(Object.values(order).some(ids=>ids.length))priorities.set(key,order);
  if(plan.unified||plan.personal||plan.started||plan.zones.length||plan.crops.length||plan.targets.length||zones.some(z=>plan.goals[z].length))next.set(key,plan);
  else next.delete(key);
}
function loadOrders() {
  const data=JSON.parse(localStorage.getItem(orderStorage)||'[]');
  if(!Array.isArray(data))return;
  const active=new Map(),priorities=new Map();
  for(const row of data) {
    if(!Array.isArray(row)||typeof row[0]!=='string'||!Array.isArray(row[1]))continue;
    const plan=blankPlan(), opts=row[2];
    plan.zones=zones.filter(z=>row[1].includes(z));
    plan.crops=qiGoalList(opts?.crops);
    // Retain the active rule when upgrading from a bed-only plan or from
    // a two-tab plan. Editing the target column replaces the old rule.
    if(opts?.cropMode==='beds'||(!opts?.cropMode&&plan.crops.length))plan.cropMode='beds';
    plan.targets=opts?.targets;
    for(const flag of ['personal','unified','started','extraBeds'])if(opts?.[flag]===true)plan[flag]=true;
    plan.priority=opts?.priority;
    plan.goals=opts?.goals;
    plan.ranks=opts?.ranks;
    if(Number.isFinite(opts?.brewFrom))plan.brewFrom=opts.brewFrom;
    if(Array.isArray(opts?.vessels))
      plan.vessels=opts.vessels.map(v=>typeof v?.herb==='string'&&typeof v.recipe==='string'&&Number.isFinite(v.from)?v:null);
    qiRememberOrder(active,priorities,row[0],plan);
  }
  orders=active;
  qiPriorities=priorities;
}
function writeOrders(next,priorities=qiPriorities) {
  const rows=[...next].map(([key,plan])=>[key,plan.zones,{
    unified:plan.unified,personal:plan.personal,started:plan.started,extraBeds:plan.extraBeds,
    crops:plan.crops,vessels:plan.vessels,targets:plan.targets,cropMode:plan.cropMode,priority:plan.priority,
    goals:plan.goals,ranks:plan.ranks,brewFrom:plan.brewFrom
  }]);
  for(const [key,{field,...ranks}] of priorities)
    if(!next.has(key))rows.push([key,[],{priority:field,ranks}]);
  if(rows.length)localStorage.setItem(orderStorage,JSON.stringify(rows));
  else localStorage.removeItem(orderStorage);
  orders=next;
  qiPriorities=priorities;
}
function editOrder(place,changes) {
  const next=new Map(orders),priorities=new Map(qiPriorities);
  const old=orders.get(place)||blankPlan(),current={...old,...changes};
  current.goals={...old.goals,...changes.goals};
  current.ranks={...old.ranks,...changes.ranks};
  if(Array.isArray(changes.targets)){
    current.cropMode='stock';
    current.crops=[];
  }
  qiRememberOrder(next,priorities,place,current);
  writeOrders(next,priorities);
}
const herbName=id=>tt.content.items.get(id)?.ten||id;
const supply=(run,dp,id)=>run.nhanVat.lockedItems?.includes(id)?0:Math.max(0,dp.kho[id]||0);
const planted=(dp,id)=>dp.linhDien.filter(b=>b.item===id).length;
function estateInfo(run,dp,zone,plan,stores) {
  const lib=tt.core.index;
  const blocked=id=>id&&!stores.dest(id);
  if(zone==='brew'){
    if(dp.brew.some(b=>b&&blocked(tt.content.brewRecipes.get(b.recipe)?.output?.item)))
      return 'Hãy dọn chỗ trong kho. Mẻ đã xong sẽ chờ được cất.';
    if(plan.vessels.some(Boolean))return 'Đang hoạt động · Làm xong mẻ nào, cất vào kho mẻ đó. Tắt để hủy các lệnh ủ chế liên tục.';
    return 'Chỉ thu · Làm xong mẻ nào, cất vào kho mẻ đó. Chọn ủ chế liên tục bên dưới để làm tiếp mẻ mới.';
  }
  const pens=dp[zone].filter(Boolean);
  if(!pens.length)return zone==='pond'?'Đặt mức dự trữ hoặc thả cá giống.':'Đặt mức dự trữ hoặc thả linh cầm.';
  const ids=[...new Set(pens.map(p=>lib.penProduct({run,content:tt.content},zone,p.item)).filter(Boolean))];
  const locked=run.nhanVat.lockedItems||[];
  if(pens.some(p=>p.nest&&(locked.includes(p.item)||locked.includes(lib.penProduct({run,content:tt.content},zone,p.item)))))
    return 'Mở khóa con giống và sản vật để thu.'+(ids.some(blocked)?' Cần dọn thêm chỗ trong kho.':'');
  if(ids.some(blocked))return 'Hãy dọn chỗ trong kho. Mỗi ô chỉ chứa được ba sản vật.';
  const count=ids.reduce((n,id)=>n+stores.total(id),0);
  const due=pens.some(p=>p.nest)?'Đã có thể thu. Người nhà sẽ thu khi thời gian trôi tiếp.':
    'Lần thu tới sau '+duration(Math.max(0,Math.min(...pens.map(p=>p.nextAt))-run.nam))+'.';
  return 'Đang hoạt động · '+(zone==='pond'?'Vớt lá và cất cá con vào kho.':'Cho linh cầm ăn và cất sản vật vào kho.')+
    ' '+due+' Trong kho · '+count+'.';
}
// Use the game's switch and save routine for both kinds of collection.
function CollectionSwitch({label,on,write,hint,reload}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  function change(checked) {
    try {write(checked);error('');refresh()}
    catch {error('Không lưu được thay đổi trên thiết bị này. Vẫn dùng thiết lập cũ.')}
  }
  async function restart(){
    try {
      if (localStorage.getItem('tu-tien:mods.booting')) {
        error('Hãy đợi trò chơi khởi động xong rồi thử lại.');return;
      }
      if (await tt.game.saveAllNow()!==true)throw Error();
      window.location.reload();
    } catch {error('Chưa xác nhận được trò chơi đã lưu. Hãy tự lưu rồi tải lại.')}
  }
  const enabled=on?.();
  const Toggle=tt.hud?.['ui/Toggle']?.Toggle;
  const control=Toggle?h(Toggle,{checked:enabled,onChange:change},label):
    h('label',{className:'ui-toggle'+(enabled?' bat':'')},
      h('input',{type:'checkbox',checked:enabled,onChange:e=>change(e.target.checked)}),
      h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
  return h(R.Fragment,null,
    label&&h('div',{className:'estate-tend'},control),
    h('div',{className:'qi-tend-note','aria-live':'polite'},err||hint(enabled)),
    reload()&&h('button',{type:'button',className:'qi-reload',onClick:restart},'Lưu và tải lại'));
}
function availablePlants(run,dp) {
  const ids=new Set([...Object.keys(dp.kho),...Object.keys(run.nhanVat.tuiDo),...dp.linhDien.map(b=>b.item)]);
  return [...ids].filter(id=>tt.core.index.canSow(tt.content.items.get(id)))
    .sort((a,b)=>herbName(a).localeCompare(herbName(b),'vi'));
}
// Bind a recipe to a single explicitly selected herb. Unknown recipes or
// recipes with more than one requirement are left to the game's picker.
function batchSize(lib,content,index,r,id){
  if(!r||r.vessel!==lib.brewVesselAt(index)||r.inputs?.length!==1||
     !Number.isFinite(r.brew_years)||r.brew_years<=0||!Number.isSafeInteger(r.output?.count)||r.output.count<1||
     !content.items.has(r.output.item))return 0;
  const input=r.inputs[0],item=content.items.get(id);
  return item&&lib.canSow(item)&&lib.matchBrewInput(input,item)&&Number.isSafeInteger(input.count)&&input.count>0?input.count:0;
}
function BrewOrders({run,dp,plan,change,stores}) {
  const h=tt.React.createElement,lib=tt.core.index;
  const plants=availablePlants(run,{...dp,kho:Object.fromEntries(stores.ids().map(id=>[id,stores.total(id)]))});
  const waiting=plan.vessels.filter((v,i)=>{
    if(!v)return false;
    const r=tt.content.brewRecipes.get(v.recipe),n=batchSize(lib,tt.content,i,r,v.herb);
    return !n||stores.available(v.herb)<n||!stores.roomForDrink(r.output.item,dp.brew);
  }).length;
  const count=plan.vessels.filter(Boolean).length;
  return h('details',{className:'qi-plan'},h('summary',null,'Ủ chế liên tục'+(count?' · Đã đặt '+count:'')+(waiting?' · Đang chờ '+waiting:'')),
    h('p',null,'Không tính linh dược đã khóa và hạt giống giữ lại để trồng. Ủ chế tự động chỉ dùng nguyên liệu trong kho.'),
    dp.brew.map((batch,i)=>{
      const jar=lib.brewVesselAt(i)==='jar',label=jar?'Vò rượu '+(i+1):'Chảo sao trà';
      const v=plan.vessels[i], r=tt.content.brewRecipes.get(v?.recipe);
      const recipes=[...tt.content.brewRecipes.values()].filter(x=>x.vessel===lib.brewVesselAt(i));
      const n=v?batchSize(lib,tt.content,i,r,v.herb):0, have=v?stores.available(v.herb):0;
      const choose=(recipe,herb)=>{
        const vessels=plan.vessels.slice();
        vessels[i]=recipe?{recipe,herb,from:run.nam}:null;
        change({vessels});
      };
      const options=recipes.flatMap(recipe=>[...new Set([...plants,...(v?[v.herb]:[])])].map(id=>{
        const count=batchSize(lib,tt.content,i,recipe,id);
        if(!count)return null;
        return h('option',{key:recipe.id+id,value:JSON.stringify([recipe.id,id])},
          (jar?'Rượu':herbName(recipe.output.item).replace(/ (Spirit|Ancient) Tea$/,''))+' · '+count+' × '+herbName(id)+' ('+stores.available(id)+')');
      }).filter(Boolean));
      let status='Không có linh dược phù hợp trong kho, trên luống hay trong túi.';
      if(v)status=!n?'Không dùng được công thức này. Hãy chọn lại.':
        herbName(r.output.item)+' · '+n+' × '+herbName(v.herb)+' mỗi mẻ. '+
        (run.nhanVat.lockedItems?.includes(v.herb)?'Linh dược đã khóa.':have<n?'Cần thêm '+(n-have)+' cây trong kho.':
         !stores.roomForDrink(r.output.item,dp.brew)?'Kho cần chỗ trống.':have+' có thể dùng. '+(batch?'Ủ lại sau khi thu.':'Bắt đầu khi thời gian trôi tiếp.'));
      return h('label',{key:i},label,
        h('select',{'aria-label':label,value:v?JSON.stringify([v.recipe,v.herb]):'',
          onChange:e=>choose(...(e.target.value?JSON.parse(e.target.value):[]))},
          h('option',{value:''},'Chỉ thu'),...options),
        (v||!options.length)&&h('small',null,status));
    }));
}
// The native estate deposits harvest minus one seed. Stock mode returns
// that seed if it does not need the automatically renewed bed.
function qiCropYield(){
  const balance=tt.core['balance/cultivation'];
  const value=balance?.HARVEST_COUNT??balance?.SO_THU??tt.core.index.HARVEST_COUNT??tt.core.index.SO_THU??3;
  return Number.isSafeInteger(value)&&value>0?value:3;
}
function qiStock(run,dp,id){
  const stored=dp.kho[id]||0, pouch=run.nhanVat.tuiDo[id]||0, growing=planted(dp,id);
  return {stored,pouch,growing,projected:stored+pouch+growing*qiCropYield()};
}
// Keep the same item ID and badge path as the planting screen. A permanent
// wrapper lets a tracker edit add its first gear without reloading the list.
function QiStockIcon({id,open,onToggle}){
  const h=tt.React.createElement,it=tt.content.items.get(id),Icon=tt.src['hud/ui/ItemIcon']?.ItemIcon;
  const name=it?.ten||herbName(id);
  return h('button',{type:'button',className:'qi-stock-icon','aria-expanded':!!open,
    'aria-label':(open?'Ẩn công dụng của ':'Xem công dụng của ')+name,'data-herb':id,
    onClick:e=>{e.stopPropagation();onToggle(id)}},
    h('span',{className:identify('qi-stock-glyph qi-small qi-vessel-icon',it)},
      Icon&&it?h(Icon,{it,size:32,className:'bnv-anh'}):name.slice(0,2)));
}
// Only an open card checks the recipes. A compatible secondary ingredient is
// an alternative, so keep those recipes separate from named requirements.
function qiStockRecipes(id){
  const main=[],side=[];
  for(const dp of tt.content.donPhuong.values()){
    if(!formulaType(dp)||!tt.content.items.has(dp.ra))continue;
    const n=(dp.chu||[]).reduce((sum,p)=>sum+(p.id===id?p.so||1:0),0);
    if(n)main.push({dp,n});
    else if(dp.phu?.some(slot=>qiFits({slot},id)))side.push({dp});
  }
  return {main,side};
}
function QiStockInfo({id,onClose}){
  const R=tt.React,h=R.createElement,it=tt.content.items.get(id),Card=tt.src['hud/ui/ItemCard']?.ItemCard;
  const ref=R.useRef(null),[expanded,expand]=R.useState(null);
  R.useSyncExternalStore(qiListen,qiVersion,qiVersion);
  const {main,side}=R.useMemo(()=>safe('bí phương dùng linh dược',()=>qiStockRecipes(id),{main:[],side:[]}),[id]);
  R.useLayoutEffect(()=>{ref.current?.scrollIntoView?.({block:'nearest',inline:'nearest'})},[id]);
  if(!it)return null;
  const known=new Set(tt.state().run?.nhanVat?.donPhuong||[]);
  const rows=matches=>[...matches].sort((a,b)=>Number(known.has(b.dp.id))-Number(known.has(a.dp.id))||
    qiName(a.dp).localeCompare(qiName(b.dp),'vi')).map(({dp,n})=>{
    const variant=qiVariant(dp),name=[qiName(dp),variant].filter(Boolean).join(' · ');
    const state=qiRecipeState(dp),all=state==='all',caption=all?'Bỏ theo dõi':state==='some'?'Theo dõi tất cả':'Theo dõi';
    const meta=[formulaType(dp),known.has(dp.id)?'Đã học':'Chưa học',n?'×'+n+' mỗi mẻ':''].filter(Boolean).join(' · ');
    return h('div',{className:'qi-herb-use',key:dp.id},
      h('div',null,h('b',null,name),h('small',null,meta)),
      h('button',{type:'button','data-recipe':dp.id,'aria-pressed':state==='some'?'mixed':all,
        'aria-label':caption+' · Bí phương '+name,onClick:()=>qiToggleRecipe(dp)},caption));
  });
  return h('section',{className:'qi-stock-info','aria-label':'Công dụng của '+it.ten,onClick:e=>e.stopPropagation()},
    h('div',{className:'qi-stock-info-head',ref},h('b',null,'Công dụng'),
      h('button',{type:'button',onClick:()=>qiOpenTracker()},'Danh sách'),
      h('button',{type:'button','aria-label':'Đóng chi tiết vật phẩm',onClick:()=>onClose()},'×')),
    Card?h(Card,{it}):h('div',null,h('b',null,it.ten),h('p',null,it.mo_ta)),
    main.length>0&&h('div',{className:'qi-herb-group'},h('b',null,'Chủ liệu'),rows(main)),
    side.length>0&&h('div',{className:'qi-herb-group'},
      h('button',{type:'button',className:'qi-herb-secondary','aria-expanded':expanded===id,
        onClick:()=>expand(expanded===id?null:id)},(expanded===id?'▾ ':'▸ ')+'Có thể làm phụ liệu · '+side.length+' bí phương'),
      expanded===id&&rows(side)));
}

// Per-estate stock targets use product IDs. Do not count a breeder as a
// second product or a pending harvest as stock already in hand.
function qiTableData(run,dp,place,plan,zone,stores){
  const L=tt.core.index,items=tt.content.items,ctx={content:tt.content,run};
  const field=zone==='field',brew=zone==='brew',goals=field?plan.targets:plan.goals[zone];
  const storedQty=id=>field?(dp.kho[id]||0):stores.total(id);
  const qty=new Map(goals.map(t=>[t.id,t.count])),held=id=>storedQty(id)+(run.nhanVat.tuiDo[id]||0);
  const eligible=brew?stores.ids().filter(k=>items.get(k)?.loai==='linh_duoc'&&stores.available(k)>0):[];
  const ids=new Set(qty.keys()),parents=new Map(),recipes=new Map(),pending=new Map();
  if(field){
    for(const id of availablePlants(run,dp))if(held(id)||planted(dp,id))ids.add(id);
    for(const donor of dp.donors||[])for(const id of Object.keys(donor.dp.kho))
      if(donor.dp.kho[id]>0&&L.canSow(items.get(id)))ids.add(id);
    if(plan.cropMode==='beds')for(const c of plan.crops)ids.add(c.id);
  }else if(brew){
    for(const r of tt.content.brewRecipes.values()){
      const id=r.output?.item;
      if(id&&items.has(id)&&dp.brew.some((b,i)=>L.brewVesselAt(i)===r.vessel)){
        ids.add(id);recipes.set(id,r);
      }
    }
    for(const b of dp.brew){
      const out=b&&tt.content.brewRecipes.get(b.recipe)?.output;
      if(out)pending.set(out.item,(pending.get(out.item)||0)+out.count);
    }
  }else{
    const stockable=tt.core['progress/estate'].canStock;
    for(const it of items.values()){
      if(!stockable(zone,it))continue;
      const id=L.penProduct(ctx,zone,it.id);
      if(!id||!items.has(id))continue;
      if(!parents.has(id))parents.set(id,[]);
      parents.get(id).push(it.id);
      if(held(id)||held(it.id)||dp[zone].some(p=>p?.item===it.id))ids.add(id);
    }
  }
  const sorted=[...new Set([...qiPriority(place,zone),...qty.keys(),...[...ids].sort((a,b)=>herbName(a).localeCompare(herbName(b),'vi'))])].filter(id=>ids.has(id));
  return sorted.map(id=>{
    const stored=storedQty(id),pouch=run.nhanVat.tuiDo[id]||0,now=pouch+stored,target=qty.get(id)||0;
    let expected=now,state='',extra='';
    if(field){
      const {growing,projected}=qiStock(run,dp,id);
      expected=projected;
      extra='Đang trồng '+growing+' luống · Dự kiến '+projected+' cây';
      const linked=(dp.donors||[]).reduce((n,c)=>n+(c.dp.kho[id]||0),0);
      if(linked)extra+=' · '+linked+' trong kho liên kết';
      if(!items.has(id))state='Không có';
      else if(run.nhanVat.lockedItems?.includes(id))state='Đã khóa';
      else if(growing)state='Đang trồng '+growing+' luống';
      else if(!stored&&linked)state='Giống ở kho liên kết';
      else if(!stored&&target)state='Cất giống vào kho';
      else if(plan.cropMode==='beds'&&plan.crops.some(c=>c.id===id))state='Theo luống cũ';
    }else if(brew){
      const r=recipes.get(id),n=pending.get(id)||0;
      expected+=n;
      if(n)state='Đang ủ chế ×'+n;
      if(r){
        const ok=eligible.filter(k=>L.matchBrewInput(r.inputs[0],items.get(k)));
        const need=r.inputs[0].count;
        extra=need+' cây → '+r.output.count+' mỗi mẻ · '+duration(r.brew_years)+'. '+(ok.length?'Trong kho dùng được · '+ok.map(k=>herbName(k)+' ×'+stores.available(k)).join(', '):'Trong kho không có linh dược phù hợp.');
        if(target&&!n&&ok.reduce((a,k)=>a+stores.available(k),0)<need)state='Thiếu linh dược';
      }else state='Không có';
    }else{
      const breeders=parents.get(id)||[],pens=dp[zone].filter(p=>p&&breeders.includes(p.item));
      const ready=pens.reduce((a,p)=>a+p.nest,0);
      expected+=ready;
      extra=breeders.map(k=>herbName(k)+' ×'+stores.available(k)+' dùng được').join(' · ')+
        ' · Đã thả '+pens.length+' con · Có thể thu '+ready;
      if(pens.length)state=ready?'Có thể thu '+ready:'Đã thả '+pens.length+' con';
      else if(target&&!breeders.some(k=>stores.available(k)>0))state=zone==='pond'?'Cất cá giống vào kho':'Cất linh cầm vào kho';
    }
    return {id,now,target,expected,state,extra,pouch,stored};
  });
}
// Grade is an attribute of the product, including when it has zero stock.
// The game normalizes unknown grades to Yellow, so check the registry first.
function qiStockGrades(rows){
  const L=tt.core.index,known=L.gradeIds?.()||[1,2,3,4,5,6,7,8],grades=new Map();
  for(const row of rows){
    const item=tt.content.items.get(row.id),raw=item?.pham_cap;
    const id=known.includes(raw)?raw:0;
    if(!grades.has(id)){
      const name=id?(L.phamAt?.(id)?.ten||craftGrades[id]||'Phẩm '+id).replace(/ (Grade|phẩm)$/u,''):'Chưa xếp phẩm';
      grades.set(id,{id,name,rank:id?(L.gradeRank?.(id)??known.indexOf(id)):Infinity});
    }
    row.grade=grades.get(id);
  }
  return [...grades.values()].sort((a,b)=>a.rank-b.rank);
}
// Keep the full plan and original indices for all writes. While typing, hold
// the edited row in its original view until blur, even across a filter boundary.
function qiStockView(rows,sort,grade,filter,editing){
  const list=[];
  for(const [index,row] of rows.entries()){
    if(grade!=='all'&&grade!==String(row.grade.id))continue;
    const target=editing?.id===row.id?editing.target:row.target;
    const gap=Math.max(0,target-row.expected);
    if(filter==='short'&&!gap||filter==='covered'&&(!target||gap)||
       filter==='active'&&!target||filter==='off'&&target)continue;
    list.push({row,index,gap});
  }
  if(sort!=='priority')list.sort((a,b)=>{
    const x=a.row,y=b.row;
    let delta=0;
    if(sort==='high'||sort==='low'){
      if(!x.grade.id||!y.grade.id)delta=Number(!!y.grade.id)-Number(!!x.grade.id);
      else delta=(x.grade.rank-y.grade.rank)*(sort==='high'?-1:1);
    }else if(sort==='name')delta=herbName(x.id).localeCompare(herbName(y.id),'vi');
    else if(sort==='stock')delta=x.now-y.now;
    else if(sort==='gap')delta=b.gap-a.gap;
    return delta||a.index-b.index;
  });
  return list;
}
function QiTargetInput({id,target,set,editing}){
  const R=tt.React,[empty,blank]=R.useState(false);
  return R.createElement('input',{type:'number',min:0,inputMode:'numeric',step:1,
    'aria-label':'Mức dự trữ '+herbName(id),value:empty?'':target,
    onFocus:e=>{editing?.({id,target});e.target.select()},onKeyDown:e=>{if(e.key==='Enter')e.target.blur()},
    onChange:e=>{
      const value=e.target.value;
      if(value===''){blank(true);return}
      const n=Number(value);
      if(Number.isSafeInteger(n)&&n>=0){blank(false);set(id,n)}
    },onBlur:()=>{if(empty){blank(false);set(id,0)}editing?.(null)}});
}
function QiStockTable({run,dp,zone,place,plan,change,stores}){
  const R=tt.React,h=R.createElement;
  const [opened,open]=R.useState(null),[focus,mark]=R.useState(null),root=R.useRef(null);
  const field=zone==='field',brew=zone==='brew',legacy=field&&plan.cropMode==='beds'&&plan.crops.length;
  const rows=qiTableData(run,dp,place,plan,zone,stores),ids=rows.map(x=>x.id);
  const [sort,by]=R.useState('priority'),[grade,choose]=R.useState('all'),[filter,limit]=R.useState('all');
  const [editing,edit]=R.useState(null);
  const [saved,report]=R.useState(false);
  const grades=qiStockGrades(rows);
  const browsing=sort!=='priority'||grade!=='all'||filter!=='all';
  const visible=qiStockView(rows,sort,grade,filter,editing);
  function reset(){
    mark(null);open(null);edit(null);by('priority');choose('all');limit('all');report(false);
  }
  const pick=(key,label,value,write,opts)=>h('select',{
    className:'qi-stock-'+key,'aria-label':label,title:label,value,'data-active':value!==opts[0][0],
    onChange:e=>{mark(null);open(null);edit(null);report(false);write(e.target.value)}
  },opts.map(([v,name])=>h('option',{key:v,value:v},name)));
  const gradeOptions=[['all','Mọi phẩm'],...grades.map(g=>[String(g.id),g.name])];
  if(!gradeOptions.some(([k])=>k===grade))gradeOptions.push([grade,'Phẩm '+grade]);
  const tools=h('div',{className:'qi-stock-tools',role:'group','aria-label':'Hiển thị dự trữ'},
    pick('sort','Sắp xếp theo',sort,by,[['priority','Ưu tiên'],['high','Phẩm ↓'],['low','Phẩm ↑'],['name','Tên A–Z'],['gap','Thiếu nhất'],['stock','Hiện có ↑']]),
    pick('grade','Lọc theo phẩm',grade,choose,gradeOptions),
    pick('filter','Lọc theo mức dự trữ',filter,limit,[['all','Tất cả'],['short','Thiếu'],['covered','Đủ'],['active','Đã đặt'],['off','Chưa đặt']]));
  const active=rows.filter(x=>x.target),covered=active.filter(x=>x.expected>=x.target).length;
  const on=field?dp.tended:plan.zones.includes(zone);
  const hasRepeats=brew&&plan.vessels.some(Boolean);
  const kind={field:'Linh dược',pond:'Cá',coop:'Sản vật',brew:'Rượu trà'}[zone];
  const put=(priority,targets)=>{
    const updates=field?{priority}:{ranks:{[zone]:priority}};
    if(targets){
      if(field)updates.targets=targets;
      else updates.goals={[zone]:targets};
    }
    if(brew){
      updates.brewFrom=run.nam;
      if(targets&&!targets.length&&hasRepeats)updates.vessels=plan.vessels.map(v=>v&&{...v,from:run.nam});
    }
    return change(updates);
  };
  // A filtered sort is a permutation of the visible slots. Keep hidden
  // ranks, saved counts and legacy plans intact, even in a sparse list.
  const sorted=sort!=='priority',partial=visible.length!==ids.length;
  const hasChange=sorted&&visible.some(({index},i)=>i>0&&visible[i-1].index>index);
  function adopt(){
    if(!hasChange||editing)return;
    const ranked=ids.slice(),slots=visible.map(x=>x.index).sort((a,b)=>a-b);
    for(const [i,x] of visible.entries())ranked[slots[i]]=x.row.id;
    if(put(ranked)){
      reset();
      report(true);
    }
  }
  function set(id,n){
    const targets=rows.map(x=>({id:x.id,count:x.id===id?n:x.target})).filter(t=>t.count>0);
    put(ids,targets);
  }
  function move(i,j){
    if(browsing||i===j||j<0||j>=ids.length)return;
    const ranked=ids.slice(),[id]=ranked.splice(i,1);
    ranked.splice(j,0,id);if(put(ranked)){report(false);mark(id);open(null)}
  }
  R.useLayoutEffect(()=>{
    if(focus)root.current?.querySelector('.qi-moved')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  },[focus,ids.join('|')]);
  const arrow=(i,d)=>h('button',{type:'button',className:d<0?'qi-up':'qi-down',
    disabled:i+d<0||i+d>=ids.length,
    'aria-label':'Chuyển '+herbName(ids[i])+(d<0?' lên':' xuống'),onClick:()=>move(i,i+d)},
    h('svg',{viewBox:'0 0 16 16',width:16,height:16,'aria-hidden':true},
      h('path',{d:d<0?'M3 10.5 8 5.5 13 10.5':'M3 5.5 8 10.5 13 5.5',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round'})));
  const cells=visible.map(({row,index:i})=>{
    const {id,now,target,expected,state,extra,pouch,stored,grade:g}=row,expanded=opened===id;
    const show=()=>{mark(null);open(expanded?null:id)};
    return h(R.Fragment,{key:id},h('tr',{'data-qi-stock-id':id,'data-qi-grade':g.id,
      style:g.id>1?{'--qi-grade':'var(--pham-'+g.id+',var(--muc,#302e26))'}:undefined,
      className:[focus===id?'qi-moved':'',expanded?'qi-shown':'',target?'qi-planned':''].join(' ')},
      h('th',{scope:'row'},h('div',{className:'qi-stock-label'},
        h(QiStockIcon,{id,open:expanded,onToggle:show}),
        h('div',null,h('button',{type:'button',className:'qi-stock-name',onClick:show,'aria-expanded':expanded},
          g.id===8?h('span',{className:'ten-vat pham-8'},herbName(id)):herbName(id)),
          h('small',null,h('span',{className:'qi-grade-text'},g.name),state?' · '+state:'')))),
      h('td',null,browsing?h('span',{className:'qi-stock-rank','aria-label':'Ưu tiên '+(i+1)},'#'+(i+1)):h('div',{className:'qi-rank'},arrow(i,-1),arrow(i,1))),
      h('td',{className:'qi-current','data-met':target?(now>=target?'yes':expected>=target?'soon':'no'):'off',
        title:stored+' trong kho · '+pouch+' trong túi'},now,
        field&&expected>now&&h('small',{className:'qi-harvest-total','aria-label':expected+' sau thu hoạch'},'→ '+expected)),
      h('td',null,h(QiTargetInput,{id,target,set,editing:sort==='gap'||filter!=='all'?edit:null}))),
      expanded&&h('tr',{className:'qi-stock-expanded'},h('td',{colSpan:4},
        h('div',{className:'qi-stock-counts'},h('b',null,'Kho '+stored+' · Túi '+pouch),
          h('div',null,extra),field?dp.locations?.map(c=>h('div',{key:c.slot},c.name+' · '+(c.dp.kho[id]||0)+' trong kho · '+planted(c.dp,id)+' đang trồng')):
            stores.rows.length>1&&stores.rows.map((c,j)=>h('div',{key:c.slot},c.name+(j?'':' (tại đây)')+' · '+(c.dp.kho[id]||0)+' trong kho')),!browsing&&i>1&&h('button',{type:'button',onClick:()=>move(i,0)},'Đưa lên đầu')),
        h(QiStockInfo,{id,onClose:()=>open(null)}))));
  });
  return h('details',{ref:root,className:'qi-plan qi-stock-plan','data-qi-zone':zone},
    h('summary',null,'Mức dự trữ'+(active.length?' · Dự kiến đủ '+covered+'/'+active.length+' loại':'')+(!on&&active.length?' · Tạm dừng':'')),
    h('p',null,(browsing?'':'Ưu tiên từ trên xuống. ')+(field?
      'Cột “Có” tính túi đồ và '+(dp.locations?'kho của mọi động phủ.':'kho tại đây.')+' → cho biết số lượng sau thu hoạch ('+qiCropYield()+' mỗi luống). Nhấn vào linh dược để xem chi tiết.':
      stores?.rows.length>1?'Cột “Có” tính túi đồ một lần và mọi kho liên kết. Nhấn vào tên để xem chi tiết.':'Cột “Có” tính túi đồ và kho tại đây. Nhấn vào biểu tượng để xem công dụng.')),
    !!legacy&&h('p',{className:'qi-notice'},'Vẫn gieo theo số luống cũ cho đến khi ngươi đổi mức dự trữ hoặc xóa kế hoạch.'),
    !!hasRepeats&&h('p',{className:'qi-notice'},active.length?'Tạm dừng ủ chế liên tục khi đang có mức dự trữ.':'Đặt mức dự trữ sẽ tạm dừng ủ chế liên tục.'),
    rows.length||browsing?tools:null,
    browsing&&h('div',{className:'qi-stock-status'},
      h('span',{role:'status'},visible.length+' / '+rows.length+(sorted?'':' · Giữ nguyên ưu tiên')),
      sorted&&h('button',{type:'button',className:'qi-use-priority',onClick:adopt,disabled:!hasChange},'Đặt thứ tự ưu tiên'),
      h('button',{type:'button',className:'qi-stock-reset',onClick:reset,'aria-label':'Đặt lại cách hiển thị dự trữ'},'Đặt lại')),
    sorted&&visible.length>0&&h('p',{className:'qi-sorted-note'},hasChange?
      (partial?'Chỉ những món đang hiện mới đổi thứ tự.':'Cột “Hạng” vẫn hiện thứ tự ưu tiên cũ cho đến khi ngươi áp dụng thứ tự mới.'):
      'Danh sách đã đúng thứ tự ưu tiên.'),
    saved&&h('p',{role:'status',className:'qi-saved-order'},'Đã lưu thứ tự ưu tiên.'),
    rows.length||browsing?h('table',{className:'qi-stock-table'+(browsing?' qi-browsing':''),'aria-label':'Mức dự trữ · '+kind},
      h('colgroup',null,h('col'),h('col',{className:'qi-col-prio'}),h('col',{className:'qi-col-now'}),h('col',{className:'qi-col-goal'})),
      h('thead',null,h('tr',null,...[kind,browsing?'Hạng':'Ưu tiên','Có','Mức'].map(name=>h('th',{scope:'col',key:name},name)))),
      h('tbody',null,cells.length?cells:h('tr',{className:'qi-no-results'},h('td',{colSpan:4},'Không có kết quả. Hãy đổi bộ lọc hoặc chọn Đặt lại.')))):h('p',null,field?'Mang theo linh dược gieo được hoặc cất vào kho ở đây.':zone==='pond'?'Mang theo cá giống hoặc thả cá vào ao.':'Mang theo linh cầm hoặc thả vào chuồng.'),
    h('small',null,browsing?'Nhấn “Đặt lại” để hiện toàn bộ danh sách và mũi tên ưu tiên. Đặt 0 để bỏ mức dự trữ.':field&&dp.locations?
      'Đặt 0 để bỏ mức dự trữ. '+(plan.extraBeds?'Luống dư dùng hạt giống theo thứ tự ưu tiên, kể cả khi đã vượt mức.':'Khi đủ mọi loại, các luống dư sẽ để trống.'):
      'Đặt 0 để bỏ mức dự trữ. Khi đủ mọi loại, tiếp tục sản xuất từ đầu danh sách.'),
    h('small',null,field?(dp.donors?.length?'Mức riêng tính kho tại đây và túi đồ. Lấy giống ở đây trước, rồi mới dùng kho liên kết.':'Tính cả linh dược đang trồng. Mỗi luống dùng một cây giống chưa khóa trong kho.'):
      brew?'Ủ chế ưu tiên linh dược tại đây, bỏ qua linh dược đã khóa và hạt giống để dành.':
      'Đặt mức lớn hơn 0 để tự thả con giống. Khi đã bù đủ, ô trống tiếp tục được thả theo thứ tự ưu tiên nếu có giống. Con giống ngươi đã thả được giữ nguyên.'),
    !on&&h('small',null,field?'Bật chăm sóc ở linh điền nào để gieo trồng tại đó.':'Bật chăm sóc để dùng mức dự trữ.'),
    !browsing&&(active.length>0||!!legacy)&&h('button',{className:'qi-clear',type:'button',onClick:()=>put(ids,[])},legacy?'Xóa kế hoạch gieo trồng':'Xóa các mức dự trữ'),
    h('small',null,'Không thể Tỉ thí PvP khi đang có lệnh chăm sóc.'));
}
function FamilySwitch({zone,place,run,dp,sect}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  const plan=orders.get(place)||blankPlan();
  function change(updates){
    try{editOrder(place,updates);error('');refresh();return true}
    catch{error('Không lưu được thay đổi này. Vẫn dùng kế hoạch đã lưu gần nhất.');return false}
  }
  const stores=qiProduction({run,content:tt.content},run.viTri,dp);
  const props={zone,place,run,dp,plan,change,stores};
  const table=h(QiStockTable,props);
  const enabled=plan.zones.includes(zone),targeted=plan.goals[zone].length>0;
  return h('div',{'data-qi-tending':zone},
    h(CollectionSwitch,{
      label:sect?'Giao đệ tử chăm':'Giao người nhà chăm',on:()=>orders.get(place)?.zones.includes(zone)??false,
      write(checked){
        const next=zones.filter(k=>k===zone?checked:plan.zones.includes(k));
        editOrder(place,{zones:next,...(zone==='brew'?{brewFrom:run.nam,...(!checked?{vessels:[]}:{} )}:{})});
        error('');refresh();
      },
      hint:on=>{
        if(!on)return targeted?'Đã tạm dừng dự trữ.':'Thu thủ công. Không thể Tỉ thí PvP khi bật tự động chăm sóc.';
        const info=safe('kho Sơn trang',()=>estateInfo(run,dp,zone,plan,stores),'Kiểm tra kho sau khi thời gian trôi tiếp.');
        const note=targeted&&!/^(Hãy dọn chỗ|Mở khóa)/.test(info)?'Tự chăm sóc khi thời gian trôi tiếp.':
          !targeted&&zone!=='brew'&&dp[zone].some(p=>!p)?'Chỉ thu. Đặt mức dự trữ để tự thả giống vào ô trống.'+(/^(Hãy dọn chỗ|Mở khóa)/.test(info)?' '+info:''):info;
        return (stores.rows.length>1?'Kho liên kết · '+stores.rows.length+' · Ưu tiên tại đây. ':'Chỉ dùng kho tại đây. ')+note;
      },
      reload:()=>false
    }),err,table,enabled&&zone==='brew'&&!targeted&&h(BrewOrders,props));
}

// Keep legacy clan identities byte-for-byte. Sect orders have their own
// namespace even when the same character heads both organisations.
const qiTreasuryStorage=ID+'.clanDraw.1';
let qiTreasuryOrders=new Map();
function qiTreasuryKey(run,key,st){
  if(!run||run.ketThuc||!key||!['clan','sect'].includes(st?.kind)||st.role!=='head'||!Number.isFinite(st.since))return;
  const id=JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,key,st.since]);
  return st.kind==='sect'?'sect:'+id:id;
}
function qiTreasuryHead(ctx,kind){
  const L=tt.core.index;
  const own=kind==='sect'?L.headAdmin?.(ctx):kind==='clan'?L.clanAdmin?.(ctx):null;
  if(own?.st?.kind===kind&&own.st.role==='head')return own;
}
function qiSaveTreasury(next){
  if(next.size)localStorage.setItem(qiTreasuryStorage,JSON.stringify([...next]));
  else localStorage.removeItem(qiTreasuryStorage);
  qiTreasuryOrders=next;
}
function qiTreasuryPanel(root,kind){
  const doc=root.ownerDocument,message=doc.createElement('p'),button=doc.createElement('button');
  const label=kind==='sect'?'Tông môn':'Gia tộc';
  message.textContent='Quản lý lệnh tự rút trong '+label+' → Kho. Nút này cũng dừng lệnh của các nhân vật cũ trên thiết bị này.';
  button.type='button';button.className='qi-reload';button.textContent='Dừng mọi lệnh tự rút · '+label;
  let confirm=false;
  button.onclick=()=>{
    if(!confirm){confirm=true;button.textContent='Xác nhận cho tất cả · '+label;return}
    try{
      qiSaveTreasury(new Map([...qiTreasuryOrders].filter(([id])=>id.startsWith('sect:')!==(kind==='sect'))));
      button.remove();
      message.textContent='Đã dừng mọi lệnh tự rút · '+label+'.';
    }catch{message.textContent='Không xóa được các lệnh trên thiết bị này.'}
  };
  root.append(message,button);
}
function qiDrawAtClose(ctx,key,st,year){
  const run=ctx?.run,L=tt.core.index;
  if(!run||ctx.readOnly||run.realmTrip||run.ketThuc)return;
  const identity=qiTreasuryKey(run,key,st);
  if(!identity)return;
  const since=qiTreasuryOrders.get(identity);
  if(!Number.isFinite(since)||!(year>since)||year!==st.year||!(year>=st.councilNext)||
     !(year>(st.termStart??st.since)))return;
  const own=qiTreasuryHead(ctx,st.kind);
  if(own?.key!==key||own.st!==st)return;
  const sect=st.kind==='sect';
  const log=text=>L.logAt(ctx,year,(sect?'Kho tông môn':'Kho gia tộc')+' · '+text,{group:'nha',slot:st.seatSlot??key});
  const cap=L.withdrawRoom?.(st),free=L.freeDrawRoom?.(st);
  if(!Number.isSafeInteger(cap)||!Number.isSafeInteger(free)||cap<=0||free<=0||
     !Number.isFinite(st.treasury)||cap>st.treasury)return;
  const room=Math.min(cap,free);
  // Use the same eligibility and transaction as Withdraw. The higher-level
  // doWithdraw calls syncAdmin again and would recurse during settlement.
  const block=L.actBlock(ctx,key,st);
  if(block){log('Bỏ qua lần tự rút này. '+block);return}
  // The game's penalty flag also goes false after a previous penalty.
  // Always require the independent free allowance, even in that case.
  if(L.drawPenaltyDue?.(st,room)!==false)return;
  const error=L.withdrawTreasury(ctx,key,st,room);
  if(error){log('Bỏ qua lần tự rút này. '+error);return}
  log('Cuối kỳ đã rút '+room+' linh thạch mà không bị trách.');
}
function QiTreasurySwitch({identity,treasury,kind}){
  const {room,free}=treasury;
  const limit=[room,free].every(n=>Number.isSafeInteger(n)&&n>=0)?Math.min(room,free):0;
  return tt.React.createElement(CollectionSwitch,{
    label:'Tự rút (không bị trách)',
    on:()=>qiTreasuryOrders.has(identity),
    write(enabled){
      const next=new Map(qiTreasuryOrders);
      if(enabled){
        // Resolving the current sect also needs the active world.
        const year=read(ctx=>{
          const own=qiTreasuryHead(ctx,kind);
          if(own&&qiTreasuryKey(ctx.run,own.key,own.st)===identity)return ctx.run.nam;
        });
        if(!Number.isFinite(year))throw Error();
        next.set(identity,year);
      }else next.delete(identity);
      qiSaveTreasury(next);
    },
    hint:()=> 'Cuối kỳ, rút tối đa mà không bị trách (hiện là '+limit+'). Cần ở '+(kind==='sect'?'tổng đàn':'phủ đệ gia tộc')+' hoặc chi nhánh đang hoạt động.',
    reload:()=>false
  });
}
// The game prices each grade separately. Expected profit includes purchased
// inputs, market saturation, escort fees and the chance of losing a caravan.
// The same comparison is used for the visible quote and the annual decision.
function qiBestGrade(options,current){
  if(!Array.isArray(options)||!options.length||!options.every(o=>
    Number.isSafeInteger(o?.grade)&&o.grade>=0&&Number.isFinite(o.profit)))return;
  let best=options.find(o=>o.grade===0&&o.profit===0);
  if(!best)return;
  for(const o of options){
    if(o.grade>0&&o.profit>0&&(o.profit>best.profit||
       (o.profit===best.profit&&o.grade===current)))best=o;
  }
  return best;
}
function qiSetupAutoGrade(handle){
  const L=tt.core.index,R=tt.React,h=R.createElement,clone=R.cloneElement;
  const core='core/admin/workshop',screen='hud/screens/admin/AdminTrade',stats='core/admin/stats';
  const has=(p,n)=>handle.patchable(p).some(f=>f.path===p&&f.names?.includes(n));
  if(!has(screen,'Workshop')||!has(core,'finishWorkshops')||!has(core,'runWorkshops')||
    !['workshopLines','workshopOf','workshopGrades','tradeOutlets','planWorkshop',
      'setWorkshopGrade','headAdmin','clanAdmin'].every(name=>typeof L[name]==='function'))return;
  const store=ID+'.autoGrade.1';
  let enabled=new Set(),ready=false;
  const saved=JSON.parse(localStorage.getItem(store)||'[]');
  if(!Array.isArray(saved)||!saved.every(x=>typeof x==='string'))return;
  enabled=new Set(saved);
  function save(id,on){
    const next=new Set(enabled);
    if(on)next.add(id);else next.delete(id);
    if(next.size)localStorage.setItem(store,JSON.stringify([...next]));
    else localStorage.removeItem(store);
    enabled=next;
  }
  // Share the treasury feature's life and leadership identity, but never its
  // settings. A new master, another life and another workshop stay independent.
  function owner(ctx,key,st){
    if(!st||!ctx?.run?.factionLive||ctx.run.realmTrip||st.role!=='head'||
       ctx.run.admin?.[key]!==st)return;
    const own=qiTreasuryHead(ctx,st.kind);
    if(own?.key===key&&own.st===st)return qiTreasuryKey(ctx.run,key,st);
  }
  const order=(id,line)=>JSON.stringify([id,line]);
  function select(ctx,key,st){
    if(!ready||!enabled.size||ctx?.readOnly||st?.regent)return;
    const id=owner(ctx,key,st);
    if(!id)return;
    const lines=L.workshopLines(st).filter(line=>enabled.has(order(id,line)));
    if(!lines.length)return;
    const grades=L.workshopGrades(ctx,key,st),outlets=L.tradeOutlets(ctx,key,st);
    if(!grades.length||!outlets.length||!grades.every(g=>Number.isSafeInteger(g)&&g>0))return;
    for(const line of lines){
      const current=L.workshopOf(ctx,key,st,line).grade;
      const offers=grades.map(g=>L.planWorkshop(ctx,key,st,line,g,outlets));
      // Missing manager or no production capacity. Preserve the last setting
      // until a real batch is possible, even if the old grade is Rest.
      if(offers.some((x,i)=>x?.grade!==grades[i]||!Number.isFinite(x.value)||x.value<=0))continue;
      const best=qiBestGrade([{grade:0,profit:0},...offers.map(x=>({grade:x.grade,profit:x.expected}))],current);
      // The higher level doSetWorkshopGrade calls syncAdmin recursively.
      if(best&&best.grade!==current)L.setWorkshopGrade(ctx,key,st,line,best.grade);
    }
  }
  // This runs once inside each annual production pass, after due upgrades
  // and commissions and before the game quotes, routes and settles the batch.
  handle.patch(core,'finishWorkshops',base=>function(ctx,key,st,year){
    const result=base.apply(this,arguments);
    if(enabled.size&&year===st?.year+1)
      safe('chọn phẩm hằng năm',()=>select(ctx,key,st));
    return result;
  });
  // On return from a time jump show the next forecast in the native figures.
  // Reopening a panel or reading a quote must never change a grade.
  if(has(stats,'syncAdmin'))handle.patch(stats,'syncAdmin',base=>function(ctx,key){
    const st=enabled.size&&ctx?.run?.admin?.[key],before=st?.year;
    const result=base.apply(this,arguments);
    if(st&&st.year>before)safe('dự báo xưởng kỳ tới',()=>select(ctx,key,st));
    return result;
  });
  function Workshop({tree,group,id,s,locked}){
    const [error,setError]=R.useState('');
    const [,refresh]=R.useReducer(n=>n+1,0);
    const on=enabled.has(id),best=s.holder&&qiBestGrade(s.options,s.grade);
    const buttons=group.props.children;
    const write=value=>{
      try {save(id,value);setError('');refresh();return true}
      catch {setError('Không lưu được. Vẫn dùng thiết lập cũ.');return false}
    };
    function change(value){
      if(!write(value)||!value||locked||!best||best.grade===s.grade)return;
      // Use the original button for an immediate change and native redraw.
      // Future batches reprice independently, even during one long seclusion.
      const i=s.options.indexOf(best),button=buttons[i]?.props?.children;
      if(button&&!button.props.disabled)button.props.onClick();
    }
    const text=locked?'Tạm dừng khi có người nhiếp chính':!s.holder?'Cần người quản lý':
      !best?'Chưa có dự báo':(on?'Kỳ tới · ':'Tốt nhất · ')+best.name+
      (best.grade?' +'+rounded(best.profit,best.profit<1?2:0):'');
    const Toggle=tt.hud?.['ui/Toggle']?.Toggle,label='Tự chọn phẩm';
    const control=Toggle?h(Toggle,{checked:on,onChange:change},label):
      h('label',{className:'ui-toggle'+(on?' bat':'')},
        h('input',{type:'checkbox',checked:on,onChange:e=>change(e.target.checked)}),
        h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
    const row=h('div',{className:'qi-auto-grade',key:'qi-auto-grade','data-line':s.line,
      role:'group','aria-label':s.name+' · '+label},
      control,h('span',{className:'hud-phu','aria-live':'polite'},error||text));
    // A direct tap, including the current grade or Rest, returns just this
    // line to manual control. Preserve the tooltips and native action.
    const groupNext=!on||locked?group:clone(group,{},...buttons.map(item=>{
      const b=item.props.children;
      return clone(item,{},clone(b,{onClick:function(){
        if(write(false))return b.props.onClick.apply(this,arguments);
      }}));
    }));
    const rows=tree.props.children,i=rows.indexOf(group);
    return clone(tree,{},...rows.slice(0,i),groupNext,row,...rows.slice(i+1));
  }
  handle.patch(screen,'Workshop',base=>function(props){
    const tree=base.apply(this,arguments);
    if(!ready||!live||!tree||props?.view?.role!=='head')return tree;
    return safe('công tắc xưởng',()=>{
      const {view,s}=props,rows=tree.props.children;
      if(!Array.isArray(rows)||!s?.line||!Array.isArray(s.options)||!s.options.length)return tree;
      const group=rows.find(row=>row?.props?.className==='ql-doan'),buttons=group?.props.children;
      if(!Array.isArray(buttons)||buttons.length!==s.options.length||!buttons.every((x,i)=>
         x?.props?.children?.type==='button'&&typeof x.props.children.props.onClick==='function'&&
         String(x.key)===String(s.options[i].grade)))return tree;
      const identity=read(ctx=>owner(ctx,view.key,ctx.run.admin?.[view.key]));
      if(!identity)return tree;
      const id=order(identity,s.line);
      const locked=!!view.lock&&view.lock.kind!=='place';
      if(locked&&!enabled.has(id))return tree;
      return h(Workshop,{key:id,tree,group,id,s,locked});
    },tree);
  });
  ready=true;
  handle.log?.('Có thể tự chọn phẩm · Kinh doanh → Xưởng');
}

function qiSetupTreasury(handle){
  const L=tt.core.index,R=tt.React,path='core/admin/stats',screen='hud/screens/admin/AdminTreasury';
  const has=(p,k)=>handle.patchable(p).some(f=>f.path===p&&f.names?.includes(k));
  if(!has(path,'closeTerm')||!has(screen,'AdminTreasury')||
     !['clanAdmin','actBlock','withdrawRoom','freeDrawRoom','drawPenaltyDue','withdrawTreasury','logAt'].every(k=>typeof L[k]==='function'))return;
  safe('thiết lập rút quỹ',()=>{
    const saved=JSON.parse(localStorage.getItem(qiTreasuryStorage)||'[]');
    if(Array.isArray(saved))qiTreasuryOrders=new Map(saved.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1])));
  });
  // closeTerm runs once per actual boundary, after yearly income and before
  // the old allowance expires. No calendar polling or save-field changes.
  handle.patch(path,'closeTerm',base=>function(ctx,key,st,year){
    if(qiTreasuryOrders.size)safe('rút quỹ',()=>qiDrawAtClose(ctx,key,st,year));
    return base.apply(this,arguments);
  });
  handle.patch(screen,'AdminTreasury',base=>function(props){
    const node=base.apply(this,arguments),v=props?.view;
    if(!live||!['clan','sect'].includes(v?.kind)||v.role!=='head')return node;
    return safe('công tắc rút quỹ',()=>{
      const identity=read(ctx=>{
        const own=qiTreasuryHead(ctx,v.kind);
        if(own?.key===v.key)return qiTreasuryKey(ctx.run,v.key,own.st);
      }),rows=node?.props?.children;
      if(!identity||!Array.isArray(rows))return node;
      const buttons=rows.find(el=>el?.props?.className==='ql-hang-nut');
      if(!buttons||!Array.isArray(buttons.props.children))return node;
      const extra=R.createElement(QiTreasurySwitch,{key:identity,identity,kind:v.kind,treasury:v.treasury});
      const controls=R.cloneElement(buttons,{className:'ql-hang-nut qi-treasury'},...buttons.props.children,extra);
      return R.cloneElement(node,{},...rows.map(el=>el===buttons?controls:el));
    },node);
  });
}

const stipendStorage=ID+'.stipends.1';
let stipends=new Set(), stipendReady=false;
function membership(run) {
  const sect=run?.tongMon;
  if(!sect?.slot || sect.slot!==run.flags?.mon_phai || run.ketThuc ||
     ![1,2,3,4].includes(sect.capBac) || !Number.isFinite(sect.namVao) ||
     !Number.isFinite(sect.namBongLoc))return;
  return JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,sect.slot,sect.namVao]);
}
function saveStipends(next) {
  if(next.size)localStorage.setItem(stipendStorage,JSON.stringify([...next]));
  else localStorage.removeItem(stipendStorage);
  stipends=next;
}
function stipendStatus(root) {
  const doc=root.ownerDocument, note=doc.createElement('p'), button=doc.createElement('button');
  note.textContent='Chỉnh cách lĩnh bổng ở Nhân vật → Tông môn. Xóa tất cả sẽ dừng tự lĩnh bổng cho mọi kiếp trên thiết bị này, kể cả những lần nhập tông trước.';
  button.type='button';button.className='qi-reload';button.textContent='Xóa mọi lệnh lĩnh bổng';
  let confirm=false;
  button.onclick=()=>{
    if(!confirm){confirm=true;button.textContent='Xác nhận cho mọi kiếp';return}
    try {
      saveStipends(new Set());button.remove();
      note.textContent='Đã dừng tự lĩnh bổng. Lưu và tải lại để áp dụng.';
    } catch {note.textContent='Không xóa được các lệnh lĩnh bổng trên thiết bị này.'}
  };
  root.append(note,button);
}
// The Deacon Hall resets the clock even on an empty claim. Elders also
// earn a peak item per two complete years, so don't settle year one alone.
const stipendInterval=sect=>sect.capBac===4?2:1;
function collectStipend(ctx) {
  const run=ctx.run;
  if(ctx.readOnly||!run||run.realmTrip||!stipends.has(membership(run)))return;
  const sect=run.tongMon, interval=stipendInterval(sect), lib=tt.core.index;
  if(!(run.nam-sect.namBongLoc>=interval)||lib.isSectLeader(ctx))return;
  const due=lib.bongLoc(ctx);
  if(!(due?.nam>=interval && (due.linhThach>0 || due.congHien>0)))return;
  // Run the ordinary payout exactly once in the current transaction. Keep
  // encounter continuations and dialogue separate. The game logs the payout,
  // handles caps, attendant goods and merit, and sets its own claim date.
  lib.applyEffects([{linh_bong_loc:true}],{...ctx,enc:undefined,transcript:undefined});
}
function StipendRow({identity,interval}) {
  const h=tt.React.createElement;
  const stop=()=>!qiTreasuryOrders.size&&!qiBedPrices&&!qiCaveExpansion&&!qiSpringsOn&&!qiDeliveryReady()&&stipendReady&&!stipends.size&&!orders.size&&!gardens;
  const start=()=>!stipendReady&&stipends.has(identity);
  return h('div',{className:'qi-stipend'},
    h('dt',null,'Bổng lộc'),
    h('dd',null,h(CollectionSwitch,{
      label:'Tự lĩnh bổng lộc tông môn',
      on:()=>stipends.has(identity),
      write(checked){
        const next=new Set(stipends);
        if(checked)next.add(identity);else next.delete(identity);
        saveStipends(next);
      },
      hint:on=>start()?'Lưu và tải lại để bắt đầu tự lĩnh bổng.':
        stop()?'Đã dừng tự lĩnh bổng. Tải lại để áp dụng.':
        !on?'Lĩnh bổng cả khi đi xa.':
        (interval===2?'Đợi đủ hai năm mới lĩnh để nhận cả vật phẩm từ ngọn núi của ngươi.':'Lĩnh khi đủ một năm, kể cả lúc đi xa.')+' Vẫn phải về tông môn khi có lệnh.',
      reload:()=>start()||stop()
    })));
}
function loadStipends(){
  safe('lệnh lĩnh bổng đã lưu',()=>{
    const keys=JSON.parse(localStorage.getItem(stipendStorage)||'[]');
    if(Array.isArray(keys))stipends=new Set(keys.filter(k=>typeof k==='string'));
  });
}
function setupStipends(handle) {
  const screen='hud/screens/character/SectLawRows',events='core/kernel/modHooks';
  const available=(path,name)=>handle.patchable(path).some(f=>f.path===path&&f.names?.includes(name));
  if(!available(screen,'SectLawRows')||!available(events,'emitModEvent')||
     !['bongLoc','isSectLeader','applyEffects'].every(name=>typeof tt.core.index[name]==='function'))
    throw Error('Phiên bản này không hỗ trợ tự lĩnh bổng. Hãy tới Chấp sự đường để lĩnh.');
  handle.patch(screen,'SectLawRows',base=>function(props){
    const rows=base.apply(this,arguments);
    if(!live||props.part==='urgent'||!props.tm||props.tm.admin)return rows;
    return safe('thiết lập tông môn',()=>{
      const run=tt.state().run,identity=membership(run);
      if(!identity)return rows;
      const R=tt.React,h=R.createElement;
      return h(R.Fragment,null,h(StipendRow,{key:identity,identity,interval:stipendInterval(run.tongMon)}),rows);
    },rows);
  });
  // A display-only session must stay eligible for Sparring. Register the
  // gameplay hook only at startup, once a gameplay option is enabled.
  if(!stipends.size&&!orders.size&&!gardens)return;
  handle.patch(events,'emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    // timePass is emitted after the clock moves and before the sect checks
    // for unpaid stipends. Never advance time or trigger a return visit.
    if(event==='timePass'&&data?.years>0&&stipends.size)
      safe('lĩnh bổng tông môn',()=>collectStipend(ctx));
    return result;
  });
  stipendReady=true;
}

// A lost clan seat or an old life must not leave an inaccessible order
// blocking Sparring. Only the estate tabs can turn collection on.
function tendingStatus(root) {
  const doc=root.ownerDocument, message=doc.createElement('p'),reset=doc.createElement('button');
  message.textContent='Quản lý gieo trồng và từng khu ở Sơn trang. Xóa mọi kế hoạch, lệnh chăm linh điền riêng và lệnh ủ chế liên tục cho mọi kiếp trên thiết bị này. Giữ nguyên thiết lập chăm sóc gốc của trò chơi.';
  reset.className='qi-reload';reset.type='button';reset.textContent='Xóa mọi lệnh chăm sóc';
  let confirm=false;
  reset.onclick=()=>{
    if(!confirm){confirm=true;reset.textContent='Xác nhận xóa lệnh ở mọi kiếp';return}
    try {
      writeOrders(new Map());reset.remove();
      message.textContent='Đã xóa các lệnh. Giữ nguyên thiết lập chăm sóc gốc của trò chơi.';
    } catch {message.textContent='Không xóa được các lệnh trên thiết bị này.'}
  };
  root.append(message,reset);
}
// Manual brewing and crafting have a separate pouch selector.
// The game still chooses eligible items, prices, locks, vessels and timing.
// Offer a standard Crafting choice in the two home menus. Native waiting,
// batch history, venue bonuses and return to the menu work as for other
// home activities. Never edit the shared encounter definitions.
function setupHomeWorkshop(handle){
  const path='core/encounter/encounter';
  if(!handle.patchable('core/').some(x=>x.path===path&&x.names?.includes('currentChoices')))return;
  handle.patch(path,'currentChoices',original=>function(ctx,def,enc){
    const choices=original.apply(this,arguments);
    if(!live||!enc||enc.scene||enc.rival||enc.done||
       (enc.id!=='ev.dong_phu'&&enc.id!=='ev.dong_phu_phu_chinh'))return choices;
    return safe('luyện chế tại nhà',()=>{
      const run=ctx.run,slot=enc.slot,L=tt.core.index;
      if(run.viTri!==slot||run.oNoi!==slot||run.ketThuc||run.tran||
         !Array.isArray(choices)||choices.some(c=>c.effects?.some(x=>x.luyen_che!==undefined)))return choices;
      const dp=L.dongPhuTai(ctx,slot),place=run.noiChon[slot];
      if(!dp||!((place?.chuNhan==='nguoi_choi'&&place.dongPhu===dp)||
         L.seatOwnerHere(ctx,slot)?.st?.seatCave===dp))return choices;
      const craft=ctx.content.encounters.get('ev.luyen_che');
      if(!craft)return choices;
      const action={text:craft.ten,requires:craft.requires,effects:[{luyen_che:true},{repeat_choices:true}]};
      return [...choices,action];
    },choices);
  });
}

// Project just recipe ingredients for the workshop. Worn tools, flames,
// currency, output capacity and time all continue to use the real character.
const qiWorkshopSources=new Map();
const qiMaterials=new Set(['linh_duoc','yeu_tai','nguyen_lieu','dan_duoc']);
// Recipe projections contain only counts. The split below references the
// individual physical stores for this action only, never a synthetic save.
// The workshop and manual brewing share the same per-store seed reserve.
function qiRecipeStores(run,dp,source){
  const store={},depots=[];
  if(source!=='pouch'){
    const group=qiCaveGroup({run,content:tt.content},run.viTri);
    if(group[0]?.dp!==dp)throw Error('Kho đã thay đổi');
    const locks=new Set(run.nhanVat.lockedItems||[]);
    for(const {slot,dp:building,name} of group){
      const free=qiIngredientStock(run,building,slot),available={};
      for(const [id,n] of Object.entries(free)){
        if(locks.has(id)||!Number.isSafeInteger(n)||n<=0||!tt.content.items.has(id))continue;
        const total=(store[id]||0)+n;
        if(!Number.isSafeInteger(total))continue;
        store[id]=total;
        available[id]=n;
      }
      depots.push({slot,dp:building,name,available,identity:qiReserveKey(run,building,slot),
        reserved:qiKeepOne(run,building,slot)});
    }
  }
  // Selecting Pouch skips stock collection, but the source button
  // should still identify the same linked stores when switching back.
  const linked=source==='pouch'?qiCaveGroup({run,content:tt.content},run.viTri).length>1:depots.length>1;
  return {store,depots,linked,reserved:depots.some(d=>d.reserved),
    route:JSON.stringify(depots.map(d=>[d.slot,d.identity,d.reserved]))};
}
function qiRecipeSplit(stock,id,n){
  const parts=[];
  for(const d of stock.depots){
    if(n<=0)break;
    const take=Math.min(n,d.available[id]||0);
    if(take>0){parts.push({d,id,take});n-=take}
  }
  return parts;
}
// Inputs have already been combined by ID. Validate the entire split before
// charging a store. The native routine is responsible for the pouch part.
function qiRecipeSpend(run,parts){
  for(const {d,id,take} of parts){
    const have=d.dp.kho[id],keep=qiReserveCount(run,d.dp,id,d.slot);
    if(!Number.isSafeInteger(take)||take<1||!Number.isSafeInteger(have)||
       run.nhanVat.lockedItems?.includes(id)||have-keep<take)
      throw Error('Nguyên liệu trong kho đã thay đổi');
  }
  for(const {d,id,take} of parts){
    if(d.dp.kho[id]===take)delete d.dp.kho[id];
    else d.dp.kho[id]-=take;
  }
}
function qiLocalInventory(run,committing=false){
  if(!live||!run?.nhanVat||run.ketThuc||run.tran||!run.viTri||run.viTri!==run.oNoi)return;
  const enc=run.active,slot=run.viTri;
  if(!enc||enc.slot!==slot||!['ev.dong_phu','ev.dong_phu_phu_chinh','ev.luyen_che'].includes(enc.id))return;
  if(!committing&&(enc.waiting?.kind!=='luyen_che'||!enc.waiting.data?.sheltered))return;
  const L=tt.core.index,ctx={...tt.game.env,run,content:tt.content},dp=L.dongPhuTai(ctx,slot),place=run.noiChon?.[slot];
  if(!dp||!((place?.chuNhan==='nguoi_choi'&&place.dongPhu===dp)||
      L.seatOwnerHere?.(ctx,slot)?.st?.seatCave===dp))return;
  const key=orderKey(run,slot,dp),source=qiWorkshopSources.get(key)||'both';
  const stores=qiRecipeStores(run,dp,source),{store}=stores,nv=run.nhanVat,pouch=nv.tuiDo;
  const pool={...pouch},locked=new Set(nv.lockedItems||[]);
  for(const id of new Set([...Object.keys(store),...Object.keys(pouch)])){
    if(!qiMaterials.has(tt.content.items.get(id)?.loai))continue;
    const a=source==='store'?0:pouch[id]??0,b=source==='pouch'?0:store[id]??0;
    if(locked.has(id)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0||!Number.isSafeInteger(a+b)||a+b===0)delete pool[id];
    else pool[id]=a+b;
  }
  return {key,source,...stores,pouch,pool,view:{...run,nhanVat:{...nv,tuiDo:pool}}};
}
function qiCraftAvailable(id){
  const run=tt.state().run;
  return (qiLocalInventory(run)?.pool||run?.nhanVat?.tuiDo)?.[id]??0;
}
function setupLocalRecipes(handle){
  const has=(path,...keys)=>handle.patchable(path).some(f=>f.path===path&&keys.every(k=>f.names.includes(k)));
  const page='hud/screens/ManLuyenChe',old='core/progress/luyen_che',modern=has('core/progress/crafting','runCraft');
  const base=modern?'core/progress/craft_base':old,actions=modern?'core/progress/crafting':old;
  const [preview,normalize,runCraft,take,materials]=modern?
    ['previewCraft','normalizeCraftChoice','runCraft','removeFromBag','batchMaterials']:
    ['chuanBiLuyen','chuanHoaLuyen','luyen','bot','canMoiMe'];
  if(!has(page,'KhungLuyenChe')||!has('hud/context','useGame')||!has(actions,preview,normalize,runCraft)||
    !has(base,take,materials))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement,attempt=new WeakMap();
  const measure=tt.core[base.slice(5)]?.[materials];
  if(typeof measure!=='function')return;
  let rendering;
  // Return the ingredient projection only for the current crafting panel.
  // The original selector stays subscribed to actual game state.
  handle.patch('hud/context','useGame',original=>function(){
    const val=original.apply(this,arguments);
    return rendering&&val===rendering.run?rendering.view:val;
  });
  function projected(ctx,stock){return {...ctx,run:stock.view}}
  handle.patch(actions,preview,original=>function(ctx,choice,venue,...args){
    const tx=attempt.get(ctx);
    const stock=tx?qiLocalInventory(ctx.run,true):rendering||qiLocalInventory(ctx.run);
    if(!stock||tx&&(stock.key!==tx.key||stock.source!==tx.source||stock.route!==tx.route)){
      if(tx)return {chan:'Kho đã thay đổi. Hãy kiểm tra lại bí phương.',soMeToiDa:0};
      return original.apply(this,arguments);
    }
    const view=projected(ctx,stock);
    const result=original.call(this,view,choice,venue,...args);
    if(!result)return result;
    // A missing optional catalyst normally drops out silently. Stop instead,
    // including if a harvest or family order changed stock between batches.
    const missing=choice.dan&&!stock.pool[choice.dan]||choice.phu?.some(id=>id&&!stock.pool[id]);
    if(!tx&&rendering)Object.assign(rendering,{choice,result,missing});
    return missing?{...result,chan:'Không có nguyên liệu đã chọn. Hãy đổi nguồn hoặc đặt lại nguyên liệu.',soMeToiDa:0}:result;
  });
  handle.patch(actions,normalize,original=>function(ctx,...rest){
    const tx=attempt.get(ctx);
    if(!tx)return original.apply(this,arguments);
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||stock.key!==tx.key||stock.source!==tx.source||stock.route!==tx.route)throw Error('Nơi luyện chế đã thay đổi');
    return original.call(this,projected(ctx,stock),...rest);
  });
  // The action clears waiting before entering runCraft. Scope deductions to
  // this one call and use native per-batch preview again as time advances.
  handle.patch(actions,runCraft,original=>function(ctx,choice,venue,...rest){
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||ctx.readOnly||!choice?.dp||!venue?.sheltered)return original.apply(this,arguments);
    attempt.set(ctx,{key:stock.key,source:stock.source,route:stock.route});
    try{return original.apply(this,arguments)}
    finally{attempt.delete(ctx)}
  });
  handle.patch(base,take,original=>function(ctx,id,n,...args){
    const tx=attempt.get(ctx);
    if(!tx)return original.apply(this,arguments);
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||stock.key!==tx.key||tx.source!==stock.source||tx.route!==stock.route||!Number.isSafeInteger(n)||n<=0||
       (stock.pool[id]||0)<n)throw Error('Lượng nguyên liệu đã thay đổi');
    const portions=qiMaterials.has(tt.content.items.get(id)?.loai)?qiRecipeSplit(stock,id,n):[];
    const used=portions.reduce((sum,p)=>sum+p.take,0);
    qiRecipeSpend(ctx.run,portions);
    if(n>used)return original.call(this,ctx,id,n-used,...args);
  });
  const cls=(el,name)=>el?.props?.className?.split?.(' ').includes(name);
  function walk(el,fn){
    if(Array.isArray(el)){
      const arr=el.map(c=>walk(c,fn));
      return arr.some((c,i)=>c!==el[i])?arr:el;
    }
    if(!R.isValidElement(el))return el;
    const next=fn(el);
    if(next)return next;
    const children=walk(el.props.children,fn);
    return children===el.props.children?el:clone(el,{children});
  }
  function panel(frame,update,reset){
    const {key,source,store,pool,result,choice,missing,linked}=frame;
    const buttons=h('div',{className:'qi-brew-source',role:'group','aria-label':'Nguồn nguyên liệu cho công thức'},
      ...[['both','Cả hai'],['store',linked?'Kho liên kết':'Kho đồ'],['pouch','Túi đồ']].map(([id,label])=>
        h('button',{key:id,type:'button','aria-pressed':source===id,onClick:()=>{
          if(source===id)return;
          qiWorkshopSources.set(key,id);
          update();
        }},label)));
    let detail=null;
    if(result?.dp&&choice){
      const batches=Math.max(1,Math.min(choice.soMe||1,result.soMeToiDa||1));
      let stored=0,bag=0,short=0;
      const rows=[];
      for(const [id,n] of measure(result.dp,choice)){
        const need=n*batches,have=Math.min(need,pool[id]||0);
        const a=source==='pouch'?0:Math.min(have,store[id]||0),b=have-a;
        stored+=a;bag+=b;short+=need-have;
        const origins=linked?qiRecipeSplit(frame,id,a).map(({d,take})=>d.name+' ×'+take):[a&&'Kho ×'+a];
        rows.push(h('div',{key:id,style:{overflowWrap:'anywhere'}},herbName(id)+' · '+[...origins,b&&'Túi ×'+b,need>have&&'Thiếu ×'+(need-have)].filter(Boolean).join(' · ')));
      }
      const incomplete=result.dp.phu?.some((_,i)=>!choice.phu?.[i]);
      const info=[stored&&(linked?'Kho liên kết ×':'Kho ×')+stored,bag&&'Túi ×'+bag,short&&'Thiếu ×'+short,incomplete&&'Chọn nguyên liệu'].filter(Boolean).join(' · ');
      if(info)detail=h('details',{key:result.dp.id},h('summary',{className:short?'qi-shortfall':''},info),...rows);
    }
    return h('div',{className:'qi-local-craft',key:'qi-local-craft'},
      h('div',{className:'qi-source-title'},'Nguyên liệu',h('small',null,linked?frame.depots.length+' kho · Ưu tiên tại đây · Bỏ qua đồ khóa':source==='both'?'Ưu tiên kho · Bỏ qua đồ khóa':'Bỏ qua đồ khóa')),
      buttons,frame.reserved&&source!=='pouch'&&h('small',null,linked?'Mỗi kho bật “Giữ 1 hạt mỗi loại” sẽ để dành một hạt giống cho mỗi loại linh dược.':'Kho giữ lại một hạt giống cho mỗi loại linh dược trồng được.'),detail,missing&&reset&&h('button',{type:'button',className:'qi-reset',onClick:reset},'Đặt lại nguyên liệu'));
  }
  handle.patch(page,'KhungLuyenChe',original=>function(){
    const [,update]=R.useReducer(v=>v+1,0);
    const run=tt.state().run,stock=safe('kho nguyên liệu luyện chế',()=>qiLocalInventory(run)),prev=rendering;
    const frame=stock&&{...stock,run};
    let tree;
    rendering=frame;
    try{tree=original.apply(this,arguments)}
    finally{rendering=prev}
    if(!tree||!frame)return tree;
    let reset;
    return walk(tree,el=>{
      if(cls(el,'lc-ds')){
        walk(el,e=>{if(cls(e,'dang-mo')&&e.type==='button')reset=e.props.onClick});
        return el;
      }
      if(cls(el,'lc-chon')&&Array.isArray(el.props.children))
        return clone(el,{children:[panel(frame,update,reset),...el.props.children]});
    });
  });
  setupHomeWorkshop(handle);
}

let manualBrewing=false;
function brewStock(run,source){
  const ctx={run,content:tt.content},dp=tt.core.index.dongPhuTai(ctx,run.viTri);
  if(!dp?.kho||!Array.isArray(dp.brew))return;
  const nv=run.nhanVat,bag=source==='pouch'?nv.tuiDo:source==='store'?{}:{...nv.tuiDo};
  const stores=qiRecipeStores(run,dp,source),{store}=stores;
  if(source!=='pouch')for(const [id,count] of Object.entries(store)){
    if(!Number.isSafeInteger(count)||count<=0||!tt.content.items.has(id))continue;
    if(Number.isSafeInteger((bag[id]||0)+count))bag[id]=(bag[id]||0)+count;
  }
  return {dp,source,...stores,view:{...ctx,run:{...run,nhanVat:{...nv,tuiDo:bag}}}};
}
function manualPlan(stock,recipe){
  const plan=tt.core.index.brewPlan(stock.view,recipe);
  // Aggregate IDs before splitting so no unit can satisfy two inputs.
  const totals=new Map(),store=[],pouch=[];
  for(const [id,n] of plan.take)totals.set(id,(totals.get(id)||0)+n);
  for(const [id,n] of totals){
    const fromStore=stock.source==='pouch'?0:Math.min(n,stock.store[id]||0);
    if(fromStore>0)store.push([id,fromStore]);
    if(n>fromStore)pouch.push([id,n-fromStore]);
  }
  const parts=store.flatMap(([id,n])=>qiRecipeSplit(stock,id,n));
  return {plan,store,pouch,parts,signature:JSON.stringify([stock.route,parts.map(({d,id,take})=>[d.slot,id,take]),pouch])};
}
function setupManualBrewing(handle){
  const path='core/progress/estate',screen='hud/screens/estate/EstateScreen';
  const has=(p,names)=>handle.patchable(p).some(f=>f.path===p&&names.every(k=>f.names.includes(k)));
  if(!has(path,['brewPlan','startBrew'])||!has(screen,['PickDialog','tabHint']))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  const selections=new Map(),pending=new WeakMap();
  // Only a confirmed manual action gets a split plan. Never transfer items
  // through the live pouch, which could be full or trigger pickup events.
  handle.patch(path,'brewPlan',original=>function(ctx,recipe,...args){
    const tx=pending.get(ctx);
    if(!tx||tx.recipe!==recipe.id)return original.call(this,ctx,recipe,...args);
    if(tx.used)return {...tx.plan,ok:false,take:[]};
    tx.used=true;
    return {...tx.plan,take:tx.pouch};
  });
  function start(ctx,place,index,id,source,expected){
    const {run,content}=ctx,recipe=content.brewRecipes.get(id);
    const stock=brewStock(run,source),dp=stock?.dp;
    const changed='Nguyên liệu đã thay đổi. Hãy mở lại công thức để kiểm tra mẻ này.';
    if(ctx.readOnly||run.ketThuc||!recipe||!dp||orderKey(run,run.viTri,dp)!==place||
       !Number.isInteger(index)||index<0||index>=dp.brew.length||dp.brew[index])return changed;
    const tx=manualPlan(stock,recipe);
    if(!tx.plan.ok||tx.signature!==expected)return changed;
    tx.recipe=id;
    pending.set(ctx,tx);
    try {
      const reason=tt.core.index.startBrew(ctx,index,id);
      if(reason)return reason;
      if(!tx.used||dp.brew[index]?.recipe!==id)throw Error(changed);
    } finally {pending.delete(ctx)}
    if(!run.dev?.infinite)qiRecipeSpend(run,tx.parts);
  }
  handle.patch(screen,'tabHint',original=>function(zone,...rest){
    return manualBrewing&&zone==='brew'?'Chọn linh dược từ túi, từ kho có thể dùng hoặc cả hai. Thu rượu và trà vào túi đồ.':
      original.call(this,zone,...rest);
  });
  handle.patch(screen,'PickDialog',original=>function(props,...rest){
    const {run,pick}=props;
    const [,refresh]=R.useReducer(i=>i+1,0);
    const options=live&&pick?.kind==='brew'&&typeof tt.game.actKinhMach==='function'&&safe('kho ủ chế',()=>{
      const dp=tt.core.index.dongPhuTai({run,content:tt.content},run.viTri);
      if(!dp?.kho||!Array.isArray(dp.brew))return;
      const place=orderKey(run,run.viTri,dp),source=selections.get(place)||'both';
      return {place,source,stock:brewStock(run,source)};
    });
    // Keep the native picker and its translated requirement text. If its
    // structure changes, keep native pouch-only actions and counts together.
    const dialog=original.call(this,props,...rest);
    if(!options||!dialog)return dialog;
    return safe('lựa chọn ủ chế',()=>{
      const {stock,place,source}=options;
      const [filter,list,hint]=dialog.props.children,rows=list.props.children;
      if(!Array.isArray(rows)||!rows.length||!hint||!rows.every(row=>
        row?.props?.actions?.props&&tt.content.brewRecipes.has(row.key)))return dialog;
      const buttons=h('div',{className:'qi-brew-source',role:'group','aria-label':'Nguồn nguyên liệu'},
        ...[['both','Cả hai'],['store',stock.linked?'Kho liên kết':'Kho đồ'],['pouch','Túi đồ']].map(([key,label])=>
        h('button',{key,type:'button','aria-pressed':source===key,onClick:()=>{selections.set(place,key);refresh()}},label)));
      const cards=rows.map(row=>{
        const recipe=tt.content.brewRecipes.get(row.key),tx=manualPlan(stock,recipe);
        const action=clone(row.props.actions,{disabled:!tx.plan.ok,onClick:()=>{
          tt.game.actKinhMach(ctx=>start(ctx,place,pick.index,recipe.id,source,tx.signature));
          props.onClose();
        }});
        const [need,separator,time]=row.props.children;
        let i=0;
        const summary=need.replace(/\d+\/(\d+)/g,(_,n)=>tx.plan.have[i++]+'/'+n);
        if(i!==recipe.inputs.length)throw Error('Không nhận ra thẻ công thức');
        const lines=(label,items,key=label)=>items.map(([id,n])=>h('div',{className:'qi-brew-portion',key:key+id,style:{overflowWrap:'anywhere'}},
          h('span',null,label),' ',herbName(id)+' ×'+n));
        const from=stock.linked?tx.parts.flatMap(({d,id,take})=>lines(d.name,[[id,take]],d.slot)):lines('Kho đồ',tx.store);
        return clone(row,{actions:action},summary,separator,time==='1 years'?'1 năm':time,...from,...lines('Túi đồ',tx.pouch));
      });
      const note='Dùng linh dược chưa khóa rẻ nhất trước.'+(stock.linked?' Cùng loại thì ưu tiên kho tại đây, rồi kho liên kết'+(source==='both'?' rồi túi đồ.':'.'):source==='both'?' Cùng loại thì ưu tiên kho.':'')+(stock.reserved?' Hạt giống để dành vẫn ở trong kho.':'');
      return clone(dialog,{},filter,buttons,clone(list,{},...cards),clone(hint,{},note));
    },dialog);
  });
  manualBrewing=true;
}

const estateReadyListeners=new Set();
function watchEstate(fn){estateReadyListeners.add(fn);return ()=>estateReadyListeners.delete(fn)}
function setupEstateUI(handle) {
  const screen='hud/screens/estate/EstateScreen';
  if(!handle.patchable('hud/').some(f=>f.path===screen&&f.names?.includes('EstateScreen')))return;
  handle.patch(screen,'EstateScreen',original=>function(props){
    const base=original.apply(this,arguments);
    const ready=tt.React.useSyncExternalStore(watchEstate,()=>live);
    if(!base||!ready)return base;
    return safe('thiết lập Sơn trang',()=>{
      const R=tt.React,{run,dp}=props,slot=run.viTri,rows=base.props.children;
      if(!Array.isArray(rows))return base;
      const zone=rows.find(r=>r?.props?.className==='estate-tabs')?.props?.value;
      const body=rows.find(r=>r?.props?.className==='estate-body');
      if(!Array.isArray(body?.props?.children)||!(zone==='field'||(zones.includes(zone)&&Array.isArray(dp?.[zone]))))return base;
      const controlCtx={...tt.game.env,run,content:tt.content};
      if(!qiAllCaves(controlCtx).some(c=>c.slot===slot&&c.dp===dp)||
         (zone!=='field'&&!qiSeatEstate(controlCtx,slot,dp)))return base;
      const place=orderKey(run,slot,dp);
      const sect=tt.core.index.seatOwnerAt?.(controlCtx,slot)?.st?.kind==='sect';
      const control=R.createElement(zone==='field'?QiFieldPlan:FamilySwitch,{key:place+zone,zone,place,run,dp,sect});
      const [intro,...rest]=body.props.children;
      // Keep the original controls and avoid promising that auto-collected brews go to the pouch.
      const text=zone==='field'?null:zone==='brew'&&R.isValidElement(intro)
        ?R.cloneElement(intro,{},manualBrewing?'Chọn nguyên liệu ủ thủ công bên dưới. Lệnh tự động chỉ dùng đồ trong kho.':'Ủ thủ công dùng đồ trong túi. Lệnh tự động chỉ dùng đồ trong kho.')
        :intro;
      const decorated=R.cloneElement(body,{},text,control,...rest);
      // The numbered Harvest All belongs to the entire estate. Older
      // builds have a field-only action, so keep their footer untouched.
      const foot=rows.find(el=>el?.props?.className==='estate-foot');
      let summary=foot;
      if(foot?.props?.children?.[1]&&tt.core.index.estateReady){
        const counts=tt.core.index.estateReady(dp,run.nam);
        const labels={field:'Linh điền',pond:'Ao',coop:'Chuồng',brew:'Ủ chế'};
        const ready=Object.keys(labels).filter(k=>counts[k]>0).map(k=>labels[k]+' '+counts[k]);
        if(ready.length){
          const [year,...actions]=foot.props.children;
          summary=R.cloneElement(foot,{},R.createElement('div',{className:'qi-ready'},year,
            R.createElement('small',null,'Có thể thu · '+ready.join(' · '))),...actions);
        }
      }
      return R.cloneElement(base,{},...rows.map(el=>el===body?decorated:el===foot?summary:el));
    },base);
  });
  estateUI=true;
}
function qiSeatEstate(ctx,slot,dp){
  return dp?.seatTier!==undefined&&!!dp.kho&&tt.core.index.dongPhuTai(ctx,slot)===dp;
}
function clanEstate(ctx,slot,dp,lib) {
  if (!dp?.kho || dp.seatTier===undefined || !slot) return false;
  const st=lib.seatOwnerAt(ctx,slot)?.st;
  return st?.kind==='clan' && (st.role==='head' || st.role==='ancestor') &&
    lib.dongPhuTai(ctx,slot)===dp;
}
// Resolve the network from the working estate, even while the player is away.
// Writes go to real stacks. Snapshots only limit what an earlier batch can spend.
function qiProduction(ctx,slot,dp,opening){
  const {run,content}=ctx,L=tt.core.index;
  const group=qiCaveGroup(ctx,slot);
  const rows=group[0]?.dp===dp?group:[{slot,dp}];
  const total=id=>rows.reduce((n,d)=>n+(d.dp.kho[id]||0),0);
  const free=(d,id,early=false)=>{
    const n=qiBrewSupply(run,d.dp,id,d.slot);
    if(!Number.isSafeInteger(n)||n<=0)return 0;
    if(!early)return n;
    const before=opening?.get(d.dp);
    return before?.now===run.nam?Math.min(n,before.free.get(id)||0):0;
  };
  const available=id=>rows.reduce((n,d)=>n+free(d,id),0);
  const ids=()=>[...new Set(rows.flatMap(d=>Object.keys(d.dp.kho)))];
  function dest(id,stores=rows){
    return id&&content.items.has(id)&&stores.find(d=>L.khoConCho(d.dp,id));
  }
  function put(id,n){
    const d=dest(id);
    if(!d||!Number.isSafeInteger(n)||n<1)return false;
    const old=d.dp.kho[id]??0;
    if(!Number.isSafeInteger(old)||old<0||!Number.isSafeInteger(old+n))return false;
    d.dp.kho[id]=old+n;
    return true;
  }
  function debit(parts){
    // Each source and item occurs at most once in a request.
    if(!parts.length||parts.some(({d,id,n})=>!Number.isSafeInteger(n)||n<1||free(d,id)<n))return false;
    for(const {d,id,n} of parts){
      const kho=d.dp.kho;
      kho[id]-=n;
      if(!kho[id])delete kho[id];
      const before=opening?.get(d.dp);
      if(before?.now===run.nam)before.free.set(id,Math.max(0,(before.free.get(id)||0)-n));
    }
    return true;
  }
  function breeder(zone,product){
    for(const d of rows)for(const id of Object.keys(d.dp.kho)){
      if(free(d,id)&&L.canStock(zone,content.items.get(id))&&L.penProduct(ctx,zone,id)===product)
        return {d,id,n:1};
    }
  }
  // The recipe matcher and price ordering are the game's. Prefer even a
  // partial local supply before filling the rest from the linked stores.
  function ingredients(r,herb,early){
    const input=r.inputs[0],parts=[],choices=[];
    for(const d of rows){
      for(const id of herb?[herb]:Object.keys(d.dp.kho)){
        const n=free(d,id,early),it=content.items.get(id);
        if(n&&it?.loai==='linh_duoc'&&L.matchBrewInput(input,it))
          choices.push({d,id,n,local:d.dp===dp,price:it.gia??0});
      }
    }
    choices.sort((a,b)=>Number(b.local)-Number(a.local)||a.price-b.price||a.id.localeCompare(b.id));
    let need=input.count;
    for(const {d,id,n} of choices){
      const take=Math.min(n,need);
      parts.push({d,id,n:take});
      need-=take;
      if(!need)return parts;
    }
  }
  // Reserve a slot per distinct expected drink, without touching a real store.
  function roomForDrink(id,jobs){
    const stores=rows.map(d=>({dp:{...d.dp,kho:{...d.dp.kho}}}));
    for(const [i,row] of rows.entries()){
      if(!row.dp.brew?.length)continue;
      if(i&&!orders.get(orderKey(run,row.slot,row.dp))?.zones.includes('brew'))continue;
      const route=i?[stores[i],...stores.filter((_,j)=>i!==j)]:stores;
      for(const job of i?row.dp.brew:jobs){
        const out=job&&content.brewRecipes.get(job.recipe)?.output;
        if(!out)continue;
        const target=dest(out.item,route);
        if(target)target.dp.kho[out.item]=(target.dp.kho[out.item]||0)+out.count;
      }
    }
    return !!dest(id,stores);
  }
  return {rows,total,available,ids,free,dest,put,debit,breeder,ingredients,roomForDrink};
}

// A manual placement stays under the player's control. Both paths use the
// game's species-specific interval, including the longer cycles of rare fish.
function qiNewPen(ctx,zone,id,automatic=false){
  const L=tt.core.index,it=ctx.content.items.get(id),now=ctx.run.nam;
  if(!it||!L.canStock(zone,it)||!Number.isFinite(now))return;
  const growth=tt.core['balance/cultivation']?.ESTATE_GROW_YEARS??1;
  const every=L.penEveryFor(it);
  if(!Number.isFinite(growth)||growth<=0||every!=null&&!(Number.isFinite(every)&&every>0))return;
  const nextAt=now+Math.max(growth,every||0);
  if(!Number.isFinite(nextAt)||nextAt<=now)return;
  return {item:id,since:now,nest:0,nextAt,...(every?{every}:{}),...(automatic?{qiStocked:true}:{})};
}

function qiSetupStockPicker(handle){
  const path='hud/screens/estate/EstateScreen',L=tt.core.index;
  if(!handle.patchable('hud/').some(x=>x.path===path&&x.names.includes('PickDialog'))||
     !L.canStock||!L.penEveryFor||!L.stockPen)return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  function options(ctx,pick,source){
    const {run,content}=ctx,{zone,index}=pick,slot=run.viTri;
    if(!['pond','coop'].includes(zone)||!Number.isInteger(index)||index<0)return;
    const dp=L.dongPhuTai(ctx,slot);
    if(!dp?.kho||!Array.isArray(dp[zone])||index>=dp[zone].length||dp[zone][index])return;
    const stores=qiProduction(ctx,slot,dp);
    if(stores.rows[0].dp!==dp||!stores.rows[0].name)return;
    const place=orderKey(run,slot,dp),bag=run.nhanVat.tuiDo;
    const ids=new Set([...(source==='pouch'?[]:stores.ids()),...(source==='store'?[]:Object.keys(bag))]);
    const choices=new Map(),counts={};
    for(const id of ids){
      const it=content.items.get(id);
      if(!it||!L.canStock(zone,it))continue;
      const locked=run.nhanVat.lockedItems?.includes(id);
      const held=source==='store'?0:bag[id]||0;
      const stored=source==='pouch'?0:stores.total(id);
      const owned=stored+held;
      if(!Number.isSafeInteger(owned)||owned<=0)continue;
      const parts=[];
      if(!locked&&stored)for(const [i,d] of stores.rows.entries()){
        const n=stores.free(d,id);
        if(n)parts.push({d,n,label:i?d.name:'Tại đây'});
      }
      if(!locked&&held>0)parts.push({n:held,label:'Túi đồ'});
      const first=parts[0],available=parts.reduce((sum,x)=>sum+x.n,0);
      const reason=locked?'Đã khóa':!available?'Không khả dụng':'';
      counts[id]=available||owned;
      const key=JSON.stringify([place,zone,index,id,source,first?.d?qiReserveKey(run,first.d.dp,first.d.slot):'pouch',first?.d?.slot]);
      choices.set(id,{key,parts,first,reason,available});
    }
    return {dp,stores,choices,counts,linked:stores.rows.length>1};
  }
  function placeOne(ctx,pick,source,id,key){
    const {run}=ctx,changed='Con giống hoặc kho đã thay đổi. Hãy mở lại ô này.';
    if(ctx.readOnly||run.ketThuc||run.tran||run.active?.waiting?.kind!=='linh_dien')return changed;
    const current=options(ctx,pick,source),choice=current?.choices.get(id);
    if(!choice?.first||choice.key!==key||choice.reason)return changed;
    const {zone,index}=pick,d=choice.first.d;
    if(!d)return L.stockPen(ctx,zone,index,id);
    // Never send a stored breeder through the live pouch. That could
    // trigger item-loss events or disturb equipped pieces and bag layout.
    const pen=qiNewPen(ctx,zone,id);
    if(!pen||!current.stores.debit([{d,id,n:1}]))return changed;
    current.dp[zone][index]=pen;
  }
  handle.patch(path,'PickDialog',base=>function(props,...rest){
    const {run,pick}=props;
    const [source,setSource]=R.useState('both');
    const view=live&&pick?.kind==='stock'&&typeof tt.game.actKinhMach==='function'&&safe('kho con giống',()=>
      options({...tt.game.env,run,content:tt.content},pick,source));
    // Only the dialog receives the merged counts. The game builds its
    // original localized item names, icons and stock buttons from them.
    const display=view?{...props,run:{...run,nhanVat:{...run.nhanVat,tuiDo:view.counts}}}:props;
    const dialog=base.call(this,display,...rest);
    if(!view||!dialog)return dialog;
    const {zone,index}=pick;
    const buttons=h('div',{className:'qi-brew-source qi-pen-source',role:'group','aria-label':'Nguồn con giống'},
      ...[['both','Cả hai'],['store',view.linked?'Kho liên kết':'Kho đồ'],['pouch','Túi đồ']].map(([key,label])=>
        h('button',{key,type:'button','aria-pressed':source===key,onClick:()=>setSource(key)},label)));
    const parts=dialog.props.children,list=Array.isArray(parts)&&parts.find(x=>x?.props?.className==='estate-pick-list');
    const unavailable=h('div',{className:'hud-phu qi-pen-empty'},'Mở lại ô hoặc lấy con giống vào túi đồ.');
    if(!list)return clone(dialog,{},unavailable);
    return safe('chọn con giống',()=>{
      let cards=list.props.children;
      if(!view.choices.size){
        const where=source==='pouch'?'túi đồ':source==='store'?(view.linked?'kho liên kết':'kho tại đây'):
          view.linked?'kho liên kết hoặc túi đồ':'kho tại đây hoặc túi đồ';
        cards=h('div',{className:'hud-phu qi-pen-empty'},'Không có '+(zone==='pond'?'cá giống':'linh cầm')+' phù hợp trong '+where+'.'+
          (!view.linked&&source!=='pouch'?' Kiểm tra Truyền tống trận ở cả hai động phủ.':''));
      }else{
        if(!Array.isArray(cards)||cards.length!==view.choices.size)throw Error('Danh sách con giống không hợp lệ');
        cards=cards.map(row=>{
          const id=row.key,choice=view.choices.get(id),action=row.props.actions;
          if(!choice||!R.isValidElement(action))throw Error('Dữ liệu con giống không hợp lệ');
          const button=clone(action,{disabled:!!choice.reason,onClick:()=>{
            if(choice.reason)return;
            tt.game.actKinhMach(ctx=>placeOne(ctx,{zone,index},source,id,choice.key));
            props.onClose();
          }});
          const origin=choice.reason||('Lấy từ '+choice.first.label);
          const detail=choice.parts.length>1?choice.parts.map(p=>p.label+' ×'+p.n).join(' · '):'';
          const pen=qiNewPen({run,content:tt.content},zone,id);
          const desc=pen?.every?'Thu lần đầu sau '+duration(pen.nextAt-run.nam)+', sau đó cứ mỗi '+duration(pen.every)+'.':
            typeof row.props.children==='string'?row.props.children.replace(/\b1 years\b/g,'1 năm'):row.props.children;
          return clone(row,{actions:button},desc,
            h('div',{className:'qi-pen-origin'+(choice.reason?' qi-blocked':''),'data-qi-item':id},
              h('b',null,origin),detail&&h('small',null,detail)));
        });
      }
      return clone(dialog,{},buttons,clone(list,{children:cards}),
        h('small',{className:'qi-pen-help'},source==='pouch'?'Dùng một con giống trong túi đồ.':
          (view.linked?'Ưu tiên tại đây, rồi kho liên kết':'Ưu tiên kho tại đây')+(source==='both'?', rồi túi đồ.':'. Không dùng đồ trong túi.')));
    },clone(dialog,{},unavailable));
  });
}

// Collect all eligible pens, including manual breeders and products already
// above target. Priorities decide what to stock, never which yields to discard.
function qiTendPens(ctx,dp,plan,zone,units,chores,notes,stores){
  const L=tt.core.index,run=ctx.run,now=run.nam,items=ctx.content.items,pens=dp[zone];
  if(!pens?.length||!Number.isFinite(now))return;
  const goals=(plan.goals?.[zone]||[]).filter(g=>Number.isSafeInteger(g.count)&&g.count>0&&items.has(g.id));
  const balances=tt.core['balance/cultivation'];
  const growth=balances?.ESTATE_GROW_YEARS??1,cap=balances?.ESTATE_NEST_MAX??3;
  if(!(Number.isFinite(growth)&&growth>0&&Number.isSafeInteger(cap)&&cap>0))return;
  const locked=id=>run.nhanVat.lockedItems?.includes(id);
  const product=item=>L.penProduct(ctx,zone,item);
  const gap=g=>g.count-(run.nhanVat.tuiDo[g.id]||0)-stores.total(g.id);
  const jobKind=zone==='pond'?'leaves':'grain';
  const chore=i=>chores.findIndex(c=>c.kind===jobKind&&c.target===i);
  const earned=new Map(),stocked=new Map(),returned=new Map(),assigned=new Set();
  const record=(map,id,n)=>map.set(id,(map.get(id)||0)+n);
  for(const [i,p] of pens.entries()){
    if(!p)continue;
    const id=product(p.item);
    if(!id||locked(p.item)||locked(id))continue;
    const job=chore(i),bonus=job>=0&&p.nest<cap?1:0;
    const count=units(p,now,L)+bonus;
    if(!stores.put(id,count))continue;
    if(bonus)chores.splice(job,1);
    p.nest=0;
    record(earned,id,count);
  }
  // A pen may be reassigned only after its nest is empty and its old
  // breeder can be safely returned. Never displace a player-stocked pen.
  const movable=i=>{
    const p=pens[i];
    return p?.qiStocked===true&&!assigned.has(i)&&!p.nest&&L.penGrown(p,now)&&
      !locked(p.item)&&!locked(product(p.item))&&!!stores.dest(p.item);
  };
  const release=i=>{
    const p=pens[i];
    if(!movable(i)||!stores.put(p.item,1))return false;
    const j=chore(i);
    if(j>=0)chores.splice(j,1);
    record(returned,p.item,1);
    pens[i]=null;
    return true;
  };
  const covered=goals.every(g=>gap(g)<=0);
  function stock(g,spare){
    if(locked(g.id)||!stores.dest(g.id))return;
    let need=covered||spare?Infinity:gap(g);
    if(need<=0)return;
    if(!spare)for(const [i,p] of pens.entries()){
      if(!p||locked(p.item)||product(p.item)!==g.id)continue;
      assigned.add(i);
      if(--need<=0)break;
    }
    while(need>0){
      const source=stores.breeder(zone,g.id);
      if(!source)break;
      const item=source.id,pen=qiNewPen(ctx,zone,item,true);
      if(!pen)break;
      let i=pens.findIndex(p=>!p);
      if(i<0){
        if(spare)break;
        i=pens.findIndex((p,j)=>product(p.item)!==g.id&&movable(j));
        if(i<0||!release(i))break;
      }
      if(!stores.debit([source]))break;
      pens[i]=pen;
      assigned.add(i);
      record(stocked,item,1);
      need--;
    }
  }
  for(const g of goals)stock(g,false);
  if(goals.length)for(const [i,p] of pens.entries()){
    if(p&&!goals.some(g=>g.id===product(p.item)))release(i);
  }
  // A missing or locked species must not leave unrelated slots idle.
  // Only use spare slots, and only species with a positive target.
  for(const g of goals){
    if(!pens.some(p=>!p))break;
    stock(g,true);
  }
  for(const [id,n] of earned){
    L.noteEstateYield(dp,now,'animals',n);
    notes.push('cất vào kho '+herbName(id)+' ×'+n);
  }
  for(const [id,n] of returned)notes.push('trả '+herbName(id)+' ×'+n+' vào kho');
  for(const [id,n] of stocked)notes.push('thả nuôi '+herbName(id)+' ×'+n);
}

// Target orders and per-vessel repeats share one clock and the same stocks.
function qiTendBrews(ctx,dp,plan,elapsed,stores,notes){
  const {run,content}=ctx,L=tt.core.index,now=run.nam,jobs=dp.brew;
  if(!Array.isArray(jobs)||!jobs.length||!Number.isFinite(now)||!Number.isFinite(elapsed)||elapsed<=0)return;
  const recipes=content.brewRecipes,targets=plan.goals?.brew||[],goals=[];
  for(const {id,count} of targets){
    if(!(Number.isSafeInteger(count)&&count>0&&content.items.has(id)))continue;
    const r=[...recipes.values()].find(r=>r.output?.item===id);
    if(r&&r.inputs?.length===1&&r.inputs[0].kind==='linh_duoc'&&
       Number.isSafeInteger(r.inputs[0].count)&&r.inputs[0].count>0&&
       Number.isSafeInteger(r.output.count)&&r.output.count>0&&
       Number.isFinite(r.brew_years)&&r.brew_years>0)goals.push({id,count,r});
  }
  const spent=new Map(),stored=new Map(),first=now-elapsed;
  function collectReady(at){
    for(const [i,b] of jobs.entries()){
      if(!b||!L.brewReady(b,at))continue;
      const out=recipes.get(b.recipe)?.output;
      if(!out||!stores.put(out.item,out.count))continue;
      jobs[i]=null;
      L.noteEstateYield(dp,now,'brews',1);
      stored.set(out.item,(stored.get(out.item)||0)+out.count);
    }
  }
  function start(i,r,at,herb){
    const end=at+r.brew_years;
    if(!(Number.isFinite(end)&&end>at))return false;
    const parts=stores.ingredients(r,herb,at<now);
    if(!parts||!stores.roomForDrink(r.output.item,jobs)||!stores.debit(parts))return false;
    jobs[i]={recipe:r.id,readyAt:end};
    for(const {id,n} of parts){
      const label=herbName(id)+' để làm '+herbName(r.output.item);
      spent.set(label,(spent.get(label)||0)+n);
    }
    return true;
  }
  const from=Number.isFinite(plan.brewFrom)?plan.brewFrom:now;
  const covered=({id,count})=>{
    let have=stores.total(id)+(run.nhanVat.tuiDo[id]||0);
    for(const b of jobs)if(b){
      const out=recipes.get(b.recipe)?.output;
      if(out?.item===id)have+=out.count;
    }
    return have>=count;
  };
  for(let at=first;;){
    collectReady(at);
    if(!targets.length){
      for(const [i,b] of jobs.entries()){
        const v=plan.vessels[i];
        if(b||!v||at<v.from)continue;
        const r=recipes.get(v.recipe);
        if(batchSize(L,content,i,r,v.herb))start(i,r,at,v.herb);
      }
    }else if(at>=from&&jobs.some(b=>!b)){
      function fill(extra){
        for(const goal of goals){
          if(!extra&&covered(goal))continue;
          for(const [i,b] of jobs.entries()){
            if(b||L.brewVesselAt(i)!==goal.r.vessel)continue;
            if(!start(i,goal.r,at))break;
            if(!extra&&covered(goal))break;
          }
        }
      }
      fill(false);
      if(goals.every(covered)&&jobs.some(b=>!b))fill(true);
    }
    if(at>=now)break;
    let next=now;
    for(const b of jobs)if(b&&b.readyAt>at&&b.readyAt<next)next=b.readyAt;
    if(targets.length){if(from>at&&from<next)next=from}
    else for(const v of plan.vessels)if(v&&v.from>at&&v.from<next)next=v.from;
    at=next;
  }
  for(const [label,n] of spent)notes.push('dùng '+n+' × '+label);
  for(const [id,n] of stored)notes.push('cất vào kho '+herbName(id)+' ×'+n);
}

function setupCollection(handle) {

  const path='core/progress/estate';
  const hooks=handle.patchable('core/').find(f=>f.path===path)?.names;
  if (!['advancePen','tendSeatField'].every(k=>hooks?.includes(k)))
    throw Error('Không thể tự động thu ở Sơn trang. Hãy thu thủ công.');

  safe('lệnh đã lưu',loadOrders);
  setupEstateUI(handle);
  if(!estateUI)return;
  // One time step may cover years. The game advances nextAt for every
  // interval, but only displays three products. Remember this step only.
  const steps=new WeakMap();
  handle.patch(path,'advancePen',original=>function(pen,now){
    const start=pen?.nextAt, before=pen?.nest;
    const result=original.apply(this,arguments);
    if (pen && typeof pen==='object') {
      steps.delete(pen);
      if (Number.isFinite(start) && start<=now && pen.nextAt>now &&
          Number.isSafeInteger(before) && before>=0 && before<=3)
        steps.set(pen,{now,start,before,end:pen.nextAt,after:pen.nest,item:pen.item});
    }
    return result;
  });
  function units(pen,now,lib) {
    const frame=steps.get(pen);
    steps.delete(pen);
    if (!frame || frame.now!==now || frame.end!==pen.nextAt ||
        frame.after!==pen.nest || frame.item!==pen.item || pen.nest!==3) return pen.nest;
    const interval=lib.penEvery(pen);
    const cycles=(frame.end-frame.start)/interval, n=Math.round(cycles);
    if (!(interval>0 && Number.isSafeInteger(n) && n>0 &&
          Math.abs(cycles-n)<1e-6 && frame.end-now<=interval+1e-6)) return pen.nest;
    return Math.max(pen.nest,frame.before+n);
  }
  // A native harvest reserves a seed of the same species. If a bed changes
  // crop, return that seed. Never exchange an immature or blocked crop.
  function plant(ctx,slot,dp,plan,ripe) {
    const lib=tt.core.index, beds=dp.linhDien, now=ctx.run.nam;
    if(!dp.tended)return [];
    if(plan.cropMode==='stock')return [];
    if(!plan.crops.length)return [];
    const stores=qiCaveGroup(ctx,slot);
    const limit=lib.fieldBeds(dp);
    const wants=new Map(plan.crops.map(p=>[p.id,p.count]));
    const notes=[];
    if([...wants.values()].reduce((a,b)=>a+b,0)>limit)return notes;
    for(const [id,target] of wants) {
      if(!lib.canSow(ctx.content.items.get(id)))continue;
      let n=0;
      while(planted(dp,id)<target) {
        const donor=stores.find(d=>supply(ctx.run,d.dp,id)>0);
        if(!donor)break;
        let old;
        if(beds.length>=limit) {
          old=beds.find(b=>ripe.has(b)&&b.sownAt===now&&b.chinNam>now&&
            planted(dp,b.item)>(wants.get(b.item)||0)&&lib.khoConCho(dp,b.item));
          if(!old)break;
        }
        const years=lib.sowYears(ctx,id)/(1+bedBonus(ctx,slot)/100);
        if(!(Number.isFinite(years)&&years>0))break;
        const next={item:id,sownAt:now,chinNam:now+years,arrayGrowth:true};
        if(old){
          dp.kho[old.item]=(dp.kho[old.item]||0)+1;
          ripe.delete(old);
          Object.assign(old,next);
        }else beds.push(next);
        if(--donor.dp.kho[id]===0)delete donor.dp.kho[id];
        n++;
      }
      if(n)notes.push('gieo '+herbName(id)+' ×'+n);
    }
    return notes;
  }
  const frames=new WeakMap(),opening=new WeakMap();
  function active(ctx,slot,dp) {
    if(!live||ctx?.readOnly||!ctx?.run||ctx.run.ketThuc||!orders.size||!dp?.kho)return;
    const plan=orders.get(orderKey(ctx.run,slot,dp))||qiWhole(ctx.run);
    if(plan&&qiSeatEstate(ctx,slot,dp))return plan;
  }
  handle.patch(path,'tendSeatField',original=>function(ctx,slot,dp){
    const frame=safe('lịch sản xuất',()=>{
      if(!live||ctx.readOnly||!dp?.kho||ctx.run.ketThuc||(!orders.size&&!(dp.tended&&dp.truyenTong?.pham)))return;
      const now=ctx.run.nam;
      // Snapshot every potential donor before its native field harvest.
      const free=new Map();
      if([...orders.values()].some(p=>p.zones.includes('brew'))){
        for(const id of Object.keys(dp.kho))if(ctx.content.items.get(id)?.loai==='linh_duoc')
          free.set(id,qiBrewSupply(ctx.run,dp,id,slot));
        opening.set(dp,{free,now});
      }
      const plan=active(ctx,slot,dp);
      if(!plan&&!(dp.tended&&dp.truyenTong?.pham))return;
      const ripe=new Set(dp.linhDien.filter(b=>b.chinNam<=now));
      return {plan,ripe,now,notes:[]};
    });
    const result=original.apply(this,arguments);
    if(frame){
      frames.set(dp,frame);
      if(frame.plan?.cropMode==='beds'&&!qiWhole(ctx.run))frame.notes=safe('kế hoạch trồng trọt',()=>plant(ctx,slot,dp,frame.plan,frame.ripe),[]);
    }
    return result;
  });
  function collect(ctx,slot,dp,elapsed) {
    const plan=active(ctx,slot,dp);
    if(!plan)return;
    const lib=tt.core.index,now=ctx.run.nam;
    const f=frames.get(dp);
    frames.delete(dp);
    const frame=f?.now===now&&f.plan===plan?f:null;
    const notes=frame?.notes||[],enabled=plan.zones;
    if(enabled.length){
      const stores=qiProduction(ctx,slot,dp,opening);
      const chores=lib.choresOf(ctx.run,dp);
      for(const zone of ['pond','coop'])if(enabled.includes(zone))
        qiTendPens(ctx,dp,plan,zone,units,chores,notes,stores);
      if(enabled.includes('brew'))qiTendBrews(ctx,dp,plan,elapsed,stores,notes);
    }
    if(notes.length)lib.log(ctx,(lib.seatOwnerAt?.(ctx,slot)?.st?.kind==='sect'?'Đệ tử tông môn · ':'Người nhà · ')+notes.join(', ')+'.','system',undefined,{group:'nha',slot});
  }
  // Run after estate production, harvest and seasonal jobs, including when
  // away from home. Re-entering the menu is never a collection trigger.
  handle.patch('core/kernel/modHooks','emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    if(event==='timePass'&&data?.years>0&&live&&!ctx.readOnly&&!ctx.run?.ketThuc)
      safe('người nhà thu hoạch',()=>{
        const lib=tt.core.index;
        if(!orders.size&&!lib.dongPhuCua(ctx).some(s=>{
          const dp=lib.dongPhuTai(ctx,s);
          return dp?.tended&&dp.truyenTong?.pham&&dp.linhDien.some(b=>b.chinNam<=ctx.run.nam);
        }))return;
        safe('gieo trồng chung',()=>qiBedOrders(ctx,frames));
        for(const slot of lib.dongPhuCua(ctx)) {
          const dp=lib.dongPhuTai(ctx,slot);
          if(dp?.seatTier!==undefined)safe('cất sản vật',()=>collect(ctx,slot,dp,data.years));
        }
      });
    return result;
  });
  handle.log?.('Chăm sóc Sơn trang · Có thể bật tắt riêng cho Ao, Chuồng và Ủ chế.');
}
// Card hints reflect recipe eligibility, regardless of current stock or
// locks. The brewery's own matcher handles dual elements and excluded fish.
const qiBrewStyles=new Map();
function qiBrewMatches(id) {
  const {items,brewRecipes}=tt.content, item=items.get(id);
  const match=tt.core.index.matchBrewInput;
  if(item?.loai!=='linh_duoc'||!brewRecipes||typeof match!=='function')return [];
  const matches=[];
  for(const r of brewRecipes.values()){
    const type=r.vessel==='jar'?'wine':r.vessel==='pan'?'tea':null;
    const product=items.get(r.output?.item);
    if(!type||!product?.ten||!r.inputs?.length)continue;
    const input=r.inputs.find(slot=>match(slot,item));
    if(input)matches.push({type,r,input,product});
  }
  return matches;
}
function qiBrewHints(id) {
  const hints=[];
  for(const {type,r,input,product} of qiBrewMatches(id)){
    const supply=input.count+' cây linh dược';
    const detail=supply+(r.inputs.length>1?' + nguyên liệu khác':'')+' → '+product.ten+' ×'+r.output.count;
    hints.push(detail);
    qiBrewStyles.set(detail,type);
  }
  return hints;
}
// The lower corner is independent of the gear and familiar markers. Don't
// take over the game's own ::after, which it uses for bulk selection.
function qiVesselMask(id) {
  if(!id || !live)return 0;
  let mask=0;
  for(const {type} of qiBrewMatches(id))mask|=type==='wine'?1:2;
  return mask;
}
function qiMarkVessels(cell,mask){
  if(!mask && !cell.hasAttribute('data-qi-vessels'))return;
  const current=cell.querySelector(':scope > .qi-brew-marks');
  if(!mask){
    current?.remove();
    delete cell.dataset.qiVessels;
    return;
  }
  const code=String(mask);
  if(current?.dataset.mask===code && cell.dataset.qiVessels===code)return;
  const group=document.createElement('span');
  group.className='qi-brew-marks';
  group.dataset.mask=code;
  group.setAttribute('role','img');
  group.setAttribute('aria-label',mask===3?'Dùng để ủ rượu và sao trà':mask===1?'Dùng để ủ rượu':'Dùng để sao trà');
  for(const [bit,kind] of [[1,'wine'],[2,'tea']]){
    if(!(mask&bit))continue;
    const badge=document.createElement('span');
    badge.className='qi-brew-badge qi-brew-'+kind;
    group.appendChild(badge);
  }
  cell.dataset.qiVessels=code;
  if(current)current.replaceWith(group);
  else cell.appendChild(group);
}
// Keep the native item card text and add a small vessel beside our lines.
// React can reuse a row when switching items, so clear stale styling too.
function qiStyleBrews(){
  if(!qiBrewStyles.size)return;
  for(const row of document.querySelectorAll('.bnv-tt > .hud-phu')){
    const type=row.childElementCount?null:qiBrewStyles.get(row.textContent);
    if(type){
      if(row.dataset.qiBrew!==type)row.dataset.qiBrew=type;
    }else if(row.hasAttribute('data-qi-brew'))delete row.dataset.qiBrew;
  }
}

function herbPreview(item) {
  if(!gardens) return;
  const it=tt.content.items.get(item), check=tt.core.index.canSow;
  if(!it || !(check ? check(it) : it.loai==='linh_duoc' && !it.tag?.some(t=>t.startsWith('ca_')))) return;
  return read((ctx,lib)=>{
    const slot=ctx.run.viTri,bonus=bedBonus(ctx,slot);
    if (!bonus) return;
    const years=timedPreview && lib.sowYearsAt?.(ctx,slot,item);
    if (Number.isFinite(years) && years>0)
      return 'Gieo ở đây · ≈ '+duration(years)+' (lớn nhanh hơn '+bonus+'%)';
    return 'Gieo ở đây · Lớn nhanh hơn '+bonus+'%';
  });
}

function caveSpeed(factor) {
  const delta = (factor-1)*100;
  if (Math.abs(delta) < 1e-7) return 'Tốc độ chuẩn';
  const p = Math.abs(delta);
  return (delta>0?'Nhanh hơn ':'Chậm hơn ')+(p<0.1 ? '<0,1' : rounded(p,1))+'%';
}
function caveTooltip(view) {
  if (!view) return [];
  const stars = '★'.repeat(view.stars)+'☆'.repeat(5-view.stars);
  const lines = [(view.label?view.label+' ':view.own?'Động phủ của ngươi ':'Động phủ ')+stars+' · '+view.speed];
  if (view.rate) lines.push(view.rate+' · '+view.qi);
  if (view.herbs) lines.push(view.herbs);
  if (view.warning) lines.push(view.warning);
  return lines;
}
// A selected place must already be in the character's discovery record, or
// physically underfoot. Never iterate over the world or inspect event rewards.
function caveAt(slot) {
  return read((ctx, lib) => {
    const run = ctx.run;
    if (!slot || (run.viTri !== slot && !run.daKhamPha?.includes(slot))) return;
    return qiKnownCave(ctx,lib,slot);
  });
}
function qiKnownCave(ctx,lib,slot){
    const run=ctx.run;
    const own = ownedCave(ctx,slot,lib);
    if(tt.core['admin/manor_town']?.townKind(ctx,slot))return qiManorRating(ctx,lib,slot,own);
    const type = lib.placeKind(ctx,run,slot)?.id;
    const terrain = type === 'noi.son_thuy' ? 'son_thuy' : type === 'noi.phe_tich' ? 'phe_tich' : 'trong';
    if (!own && type && !['noi.son_thuy','noi.phe_tich','noi.hoang_da'].includes(type)) return;
    if (!own && lib.isAbyss?.(ctx,slot)) return {stars:0,speed:'Không khả dụng',warning:'Không thể lập động phủ ở Vô Nhai Uyên'};
    const danger = lib.mucHiem(lib.doChenh(ctx,run,slot));
    if (!own && danger?.id === 'tu_dia') return {stars:0,speed:'Không khả dụng',warning:'Tử địa · Không thể lập động phủ'};
    const block = !own && lib.lyDoKhongLap(ctx,slot);
    const scale = own?.heSo ?? lib.HE_SO_DONG_PHU[terrain];
    const bonus = !own && lib.isWildMasterVacant?.(ctx,slot)
      ? tt.core['balance/encounter']?.WILD_MASTER_LAIR_BONUS ?? 1 : 1;
    const site = scale * bonus;
    // For a prospective cave use a temporary view with the new site present.
    // This is important because the outdoor qi cap differs from cave qi.
    const preview = own ? ctx : {...ctx,run:{...run,viTri:slot,noiChon:{...run.noiChon,
      [slot]:{...run.noiChon[slot],chuNhan:'nguoi_choi',dongPhu:{heSo:site}}
    }}};
    const qi = own ? lib.linhKhiTai(ctx,slot) : lib.linhKhiTai(preview,slot,[],true);
    const factor = site * qi.heSo;
    const rate = lib.tuViMotNamBeQuan(ctx) * factor;
    if (!(rate > 0 && Number.isFinite(rate))) return;
    const stars=caveStars(factor),growth=gardens?growthBonus(stars):0;
    return {
      stars, speed:caveSpeed(factor), own:!!own, spring:qiSpringLabel(ctx,slot),
      herbs:growth?'Linh dược lớn nhanh hơn '+growth+'% · Chỉ áp dụng cho cây mới gieo':'',
      rate:'≈ '+rounded(rate)+' tu vi/năm', qi:'Linh khí '+qi.ten,
      breakdown:'Địa thế '+times(site)+' · Linh khí '+qi.ten+' '+times(qi.heSo)+' = '+times(factor),
      warning:block && !(qiBandsReady && String(block).startsWith(qiGangReason)) ? (qiCaveExpansion?String(block):'Hiện chưa thể lập động phủ ở đây') : ''
    };
}

function forecast() {
  return read((ctx, lib) => {
    const nv = ctx.run.nhanVat;
    const max = lib.CANH_GIOI_MAX ?? lib.CANH_GIOI.length - 1;
    if (nv.canhGioi >= max) return { value:'Cảnh giới tối cao', detail:'Không còn đại cảnh giới nào cao hơn.' };
    const next = lib.canhGioi(nv.canhGioi + 1);
    const current = tt.game.cultivationAtLocation();
    const rate = current?.tuViNam;
    if (!(rate > 0) || current.chan) {
      return {value:'Tạm dừng', detail:current?.chan || 'Không thể bế quan ở đây.'};
    }
    // Current through Great Perfection, including the difficulty-adjusted
    // remaining bottleneck cost. No pills, prospective formation or auto-break.
    const need = lib.retreatTargetGain(ctx,{untilExhausted:true,autoBreak:[]});
    const stage = lib.retreatTargetGain(ctx,{nextMinorRealm:true,autoBreak:[]});
    const speed = lib.tocDoTuLuyen(nv,ctx.content);
    const trials = lib.namLichLuyenCon(nv,speed,rate/(lib.TU_VI_MOI_NAM * speed));
    const slow = lib.HE_SO_NGUNG_TRE_BE_QUAN;
    if (![need,stage,rate,next.namXungKich].every(Number.isFinite) ||
        !(trials >= 0 && slow > 0)) return;
    function years(gain) {
      const base = gain/rate;
      return Math.min(trials,base) + Math.max(0,base-trials)/slow;
    }
    const study = years(need);
    const attempt = next.namXungKich;
    const total = study + attempt;
    const left = lib.thoNguyenToiDa(nv) - nv.tuoi;
    const lines = [next.ten + ' · ' + (study > 0.00001 ? 'Bế quan '+duration(study) : 'Tu vi đã đầy')
      +' + '+duration(attempt)+' để đột phá nếu thành công ngay lần đầu.'];
    if (stage + 0.00001 < need) lines.push('Lên tiểu cảnh giới kế tiếp sau khoảng ' + duration(years(stage)) + '.');
    lines.push('Tại đây, tu vi tăng ' + rounded(rate) + '/năm' + (study > trials
      ? (trials > 0 ? ' trong ' + duration(trials) + ', sau đó còn ' : ' khi còn lịch luyện, nay chỉ còn ') +
         rounded(rate*slow) + '/năm do cạn lịch luyện.' : '.'));
    lines.push('Đã tính thời gian phá bình cảnh. Giả định bế quan liên tục tại đây, không dùng đan dược và đã đủ các điều kiện khác.');
    if (total >= left) lines.push('Với tốc độ này, thọ nguyên còn lại không đủ để đột phá.');
    return {value: (total >= left ? '! ' : '') + '≈ ' + duration(total), detail:lines.join('\n')};
  });
}

// Read-only item uses for the player's entire familiar pouch, including reserves.
// Ask the public mod API about each individual. No feeding, planning or equipping
// actions run here, and we never initialize a missing familiars array in the save.
function makePetIndex(tt, run, catalog = false) {
  const result = new Map();
  const owner = run?.nhanVat;
  const pets = owner?.familiars?.filter(p =>
    p && ['linh_thu', 'thu', 'trung'].includes(p.kind) && !p.buried);
  if (!pets?.length) return result;

  const data = tt.content;
  const api = tt.core;
  const familiar = api['familiar/familiar'];
  const growth = api['familiar/growth'];
  const spirit = api['familiar/pet'];
  const swarm = api['familiar/swarm'];
  const training = api['familiar/refine'];
  const form = api['familiar/transform'];
  const bag = api['character/tui_do'];
  const maxRealm = api['kernel/realms']?.CANH_GIOI_MAX ?? 5;
  const stock = new Map();
  for (const [id, count] of Object.entries(owner.tuiDo ?? {})) {
    if (!(count > 0)) continue;
    const item = data.items.get(id);
    if (!item) continue;
    if (owner.kinhMach?.manh && bag?.soTrongTui?.(owner, id) <= 0) continue;
    stock.set(id, item);
  }
  // Merchants, chests and material pickers can display items we don't own.
  // Cache the evolution plans once, then check only IDs actually rendered.
  if (!catalog && !stock.size) return result;
  const meals = [];

  const uses = new Map();
  function mark(id, priority, tag, detail) {
    if (!id || (!catalog && !stock.has(id))) return;
    if (!uses.has(id)) uses.set(id, []);
    uses.get(id).push({ priority, tag, detail });
  }

  for (const pet of pets) {
    const name = familiar.familiarName(data, pet);
    const gu = swarm.isSwarm(pet);
    const atPeak = growth.isBottleneck(pet);
    const canFeed = !atPeak || (gu && swarm.swarmOf(pet) < swarm.SWARM_FULL);
    const canTrain = training?.refineLock && !training.refineLock(pet, data);
    const remaining = canTrain
      ? training.refineThreshold(pet, data) - training.refinePoints(pet) : 0;

    // The owner may be at the same realm. Preview the next realm in a detached
    // record so that the future core rank doesn't get capped to today's rank.
    if (pet.realm < maxRealm && data.enemies.has(pet.template)) {
      const next = pet.realm + 1;
      const preview = owner.canhGioi >= next ? owner : { ...owner, canhGioi: next };
      const branches = growth.evolveBranches(data, pet);
      for (const branch of branches) {
        const target = data.enemies.get(branch.id)?.ten;
        const materials = growth.evolveMaterials(data, preview, pet, branch);
        for (const [id, qty] of Object.entries(materials)) {
          const route = target ? name + ' → ' + target : name;
          mark(id, 6, 'Tiến', route + ' · Nguyên liệu tiến hóa ×' + qty);
        }
      }
      if (form?.needsTransform?.(pet)) {
        for (const id of form.transformRelics(data, pet)) {
          mark(id, 6, 'Tiến', name + ' · Có thể chọn làm vật quý để hóa hình');
        }
      } else {
        const realm = growth.evolvedRealm?.(data, preview, pet) ?? next;
        for (const id of growth.evolveAuxOptions?.(data, pet, realm) ?? []) {
          mark(id, 3.5, 'Trợ', name + ' · Phụ liệu không bắt buộc cho lần tiến hóa tới');
        }
      }
    }

    meals.push((id, item) => {
      const standard = item.cho_an?.loai?.includes(pet.kind);
      if (canFeed) {
        if (gu) {
          const food = swarm.swarmFood(data, pet, item);
          if (food?.fit === 'fit') {
            mark(id, 4, 'Thích', name + ' · Món trùng ưa thích, bổ sung gấp đôi số con cho đàn');
          } else if (food) {
            mark(id, 2, 'Ăn', name + (food.fit === 'off'
              ? ' · Trùng ăn được, chỉ nhận nửa tu vi' : ' · Thức ăn cho trùng'));
          }
        } else if (standard) {
          const favorite = spirit.isPet(pet) && spirit.isFavoriteFood({ content: data }, pet, id);
          mark(id, favorite ? 4 : 2, favorite ? 'Thích' : 'Ăn', name + (favorite ? ' · Món ưa thích' : ' · Thức ăn cho thú'));
        }
      }
      if (standard && familiar.isTreatItem?.(data, pet, id)) {
        if (remaining > 0) {
          mark(id, 3, 'Luyện', name + ' · Nâng tư chất cần thêm ' + remaining +
            ' phần thức ăn và linh thạch');
        } else if (!canFeed) {
          mark(id, 1, 'Luyện', name + ' · Đủ phẩm để đổi chiêu');
        }
      }
    });
  }

  function get(id) {
    if (!id || result.has(id)) return result.get(id);
    const item = catalog ? data.items.get(id) : stock.get(id);
    if (!item) return;
    for (const check of meals) check(id, item);
    const entries = uses.get(id);
    if (!entries?.length) {
      if (catalog) result.set(id, null);
      return;
    }
    entries.sort((a, b) => b.priority - a.priority);
    const lines = new Set(entries.map(e => e.detail));
    if (owner.lockedItems?.includes(id)) lines.add('Vật phẩm đã khóa');
    result.set(id, { tag: entries[0].tag, detail: [...lines].join('\n') });
    return result.get(id);
  }
  if (catalog) return {get};
  for (const id of stock.keys()) get(id);
  return result;
}
// This is a per-life notebook on this device. No game-state changes or extra
// actions are required. Map previews never write to the notebook.
let notebook, inlineVisits = false;
function visitKey(run) {
  return ID+'.visits.1.'+JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau]);
}
function trackVisits() {
  const run=tt.state()?.run;
  if (!run?.viTri || !Number.isFinite(run.nam) || run.ketThuc) {
    notebook=null;
    return;
  }
  const key=visitKey(run), slot=run.viTri, now=run.nam;
  const changed=key!==notebook?.key;
  let dirty=false;
  if (changed) {
    const stored=safe('lịch sử ghé thăm trên thiết bị',()=>JSON.parse(localStorage.getItem(key)||'{}'),{});
    notebook={key,dates:Object.create(null)};
    for(const [id,date] of Object.entries(stored || {})) {
      if(Number.isFinite(date) && date<=now && run.daKhamPha?.includes(id)) notebook.dates[id]=date;
      else dirty=true;
    }
  }
  const book=notebook;
  // Rolling back a save must not reveal entries from later in this life.
  if(now<book.time || (book.here && book.here!==slot && !run.daKhamPha?.includes(book.here))) {
    for(const [id,date] of Object.entries(book.dates)) {
      if(date>now || !run.daKhamPha?.includes(id)) delete book.dates[id];
    }
    book.here=null;
    dirty=true;
  }
  if(book.here!==slot) {
    // The time before departure excludes time spent on the road.
    if(book.here) book.dates[book.here]=book.time;
    book.dates[slot]=now;
    book.here=slot;
    dirty=true;
  }
  book.time=now;
  if(dirty) safe('lịch sử ghé thăm trên thiết bị',()=>localStorage.setItem(key,JSON.stringify(book.dates)));
}
// Use the game's calendar months, including the rollover from month 12 to 1.
// Subtract the month indices so a partial month doesn't shift the label.
const visitMonth = year => Math.floor(year * 12 + 1e-9);
function visitAge(now, date, estimated=false) {
  if (!Number.isFinite(now) || !Number.isFinite(date)) return 'Chưa rõ lần ghé gần nhất';
  const elapsed=Math.max(0,visitMonth(now)-visitMonth(date));
  if (!elapsed) return estimated ? 'Lần ghé gần nhất · tháng này (ước tính)' : 'Lần ghé gần nhất · tháng này';
  const years=Math.floor(elapsed/12), months=elapsed%12;
  const parts=[];
  if (years) parts.push(years+' năm');
  if (months) parts.push(months+' tháng');
  return (estimated?'Lần ghé gần nhất ≈ ':'Lần ghé gần nhất · ')+parts.join(' ')+' trước';
}
function visitNote(slot) {
  if(!live || !slot) return;
  const run=tt.state().run;
  if(!run || run.ketThuc) return;
  if(run.viTri===slot) return 'Đang ở đây';
  if(!run.daKhamPha?.includes(slot)) return 'Chưa từng đến';
  let date=notebook?.key===visitKey(run)?notebook.dates[slot]:undefined;
  if(!Number.isFinite(date)) {
    // An established cave may retain an actual visit date from before install.
    date=read((ctx,lib)=>ownedCave(ctx,slot,lib)?.lastVisit);
  }
  if(Number.isFinite(date) && date<=run.nam) return visitAge(run.nam,date);
  // Only use the structured travel events, never a mention in quest text.
  // Log timestamps round to tenths of a year. Keep that estimate visible.
  const log=run.log || [];
  for(let i=log.length-1;i>=0;i--) {
    const {msg,nam}=log[i];
    if(!msg || !Number.isFinite(nam) || nam>run.nam+0.051) continue;
    const id=msg.k==='Thuyền tuyến {tuyen} cập bến {ben}.' ? msg.p?.ben?.noi :
      ['Ngươi đi tới {noi} ({thoi}).','Ngươi đi tới {noi} ({thoi}, có qua đò).',
       'Ngươi truyền tống tới {noi} (0,05 năm).'].includes(msg.k) ? msg.p?.noi?.noi : null;
    if(id===slot) return visitAge(run.nam,nam,true);
  }
  return 'Chưa rõ lần ghé gần nhất';
}
// Use the same matching and item selectors as the fishing activities. Only an
// opened card asks for candidates. No roll, map note or change to the run.
const fishingIds=['ev.cau_ca_lang_chai','ev.cau_ca_ben_do','ev.cau_ca_dam_hoang'];
function fishingHere(ctx,lib,slot) {
  if(!ctx.world.slotById.has(slot)) return [];
  const entries=[];
  for(const id of fishingIds) {
    const event=ctx.content.encounters.get(id);
    if(event && lib.matchesPlace(ctx,event,slot)) entries.push(event);
  }
  return entries;
}
function fishingText(slot) {
  return read((ctx,lib)=>{
    if(ctx.run.viTri!==slot && !ctx.run.daKhamPha?.includes(slot)) return [];
    const lines=[];
    for(const event of fishingHere(ctx,lib,slot)) {
      lines.push('🎣 '+event.ten);
      const fish=safe('các loại cá có thể câu',()=>{
        const vars=lib.encounterVars(event);
        return [...new Set([vars.ca,vars.ca_phu].filter(v=>v?.from==='item')
          .flatMap(v=>lib.ungVien(ctx,v,slot)).map(f=>f.ten).filter(Boolean))];
      },[]);
      if(fish.length) lines.push('Có thể câu được · '+fish.join(' hoặc '));
    }
    return lines;
  });
}
function fishingLayer(layer,api) {
  const pins=new Map();
  let scale,previous,history,where,region,year,mask;
  layer.label='Quiet Insight · Điểm câu cá';
  layer.eventMode='none';
  function scalePins() {
    const z=api.map?.cam?.scale;
    if(!z || z===scale) return;
    scale=z;
    // Keep the icon legible at normal zoom and small in a world overview.
    const k=Math.min(1,Math.max(.46,z*.85))/z;
    for(const pin of pins.values()) pin.scale.set(k);
  }
  function sync(){
    const run=api.state().run;
    const active=run&&!run.ketThuc?run:null;
    const shown=qiMapMatches(active);
    if(mask===shown && active===previous && history===active?.daKhamPha?.length &&
      where===active?.viTri && region===active?.noiChon && year===active?.nam) return;
    const targets=new Map();
    if(active) api.game.read(ctx=>{
      const known=new Set(ctx.run.daKhamPha);
      known.add(ctx.run.viTri);
      for(const slot of known) {
        if(slot && (!shown||shown.has(slot)) && fishingHere(ctx,api.core.index,slot).length)
          targets.set(slot,ctx.world.slot(slot));
      }
    });
    mask=shown;previous=active;history=active?.daKhamPha?.length;where=active?.viTri;
    region=active?.noiChon;year=active?.nam;
    let changed=false;
    for(const [slot,pin] of pins) if(!targets.has(slot)){
      pins.delete(slot);
      pin.destroy();
      changed=true;
    }
    for(const [slot,pt] of targets) {
      let pin=pins.get(slot);
      if(!pin) {
        pin=new api.pixi.Graphics();
        pin.label='qi-fish-'+slot;
        pin.eventMode='none';
        // A fish silhouette on a teal seal, set clear of the location name.
        pin.circle(-22,0,9).fill(0x124f51).stroke({width:1.4,color:0xffefbd});
        pin.ellipse(-20.6,0,4.65,3.05).fill(0xfff3d2);
        pin.poly([-28,-3.1,-23.6,0,-28,3.1]).fill(0xfff3d2);
        pin.circle(-18.65,-.5,.86).fill(0x124f51);
        layer.addChild(pin);
        pins.set(slot,pin);
        changed=true;
      }
      if(pin.x!==pt.x||pin.y!==pt.y) {
        pin.position.set(pt.x,pt.y);
        changed=true;
      }
    }
    if(changed) {
      scale=undefined;
      scalePins();
      api.map?.requestRender?.();
    }
  }
  const refresh=()=>safe('bản đồ điểm câu cá',sync);
  layer.onRender=()=>safe('thu phóng điểm câu cá',scalePins);
  refresh();
  const stop=api.subscribe(refresh),stopFilter=qiWatchPlaces(refresh);
  return ()=>{stop?.();stopFilter();layer.onRender=null;pins.clear();};
}
function setupVisits(handle) {
  handle.patch('hud/MapPanel','NodeInfo',base=>function(props) {
    const panel=base.call(this,props);
    if(!live || !panel) return panel;
    return safe('lần ghé gần nhất',()=>{
      const R=tt.React;
      const rows=panel.props.children;
      if(!Array.isArray(rows)) return panel;
      const last=rows[rows.length-1];
      const note=visitNote(props.slot);
      if(!note || !R.isValidElement(last) || last.props.className!=='hud-phu') return panel;
      const travel=last.props.children;
      const info=R.createElement('span',{className:'qi-last'},note);
      const line=R.cloneElement(last,{},...(Array.isArray(travel)?travel:[travel]),info);
      return R.cloneElement(panel,{},...rows.slice(0,-1),line);
    },panel);
  });
  inlineVisits=true;
}
function compactVisits() {
  return !inlineVisits || safe('chế độ thu gọn',()=>localStorage.getItem('thanhThiGon')==='1',false);
}
// Only decorate the choice cards. Never change eligibility, order or selection.
function masterLine(id) {
  const n=tt.state().run?.npc?.[id],lib=tt.core.index;
  const person=n && tt.game.masterPerson?.(id);
  const score=person?.affinity??n?.haoCam;
  if (!n || person?.stranger || n.chuaGap || !Number.isFinite(score))
    return {text:'Chưa rõ quan hệ',tone:'unknown'};
  const enemy=lib.actsHostile?.(n), bond=person?.bond?.label||lib.bondLabel?.(n);
  const status=lib.tenHaoCam(score);
  const tone=enemy||score<=-50?'hostile':score<=-20?'cold':score>=20?'warm':'plain';
  const label=(score>0?'+':'')+rounded(score,1);
  return {text:(tone==='hostile'?'⚠ ':'')+[bond,status+' ('+label+')'].filter(Boolean).join(' · '),tone};
}
function setupMasters(handle) {
  const files=handle.patchable('hud/');
  const current=files.some(f=>f.path==='hud/screens/MasterPicker'&&f.names.includes('MasterPicker'));
  const path=current?'hud/screens/MasterPicker':'hud/RunPanels', name=current?'MasterPicker':'HoSoSuPhu';
  if (!files.some(f=>f.path===path&&f.names.includes(name))) return;
  handle.patch(path,name,original=>function(props){
    const base=original.apply(this,arguments);
    if(!live||!base)return base;
    return safe('quan hệ với sư phụ',()=>{
      const R=tt.React,children=base.props.children;
      const list=current?children.find(el=>el?.props?.className==='master-pick-list'):base;
      const cards=list?.props?.children;
      if(!Array.isArray(cards))return base;
      const views=cards.map((card,i)=>{
        const id=current?props.choices[i]?.person:props.ids[i];
        if (!id||!R.isValidElement(card))return card;
        const {text,tone}=masterLine(id);
        const line=R.createElement('span',{key:'qi_bond',className:'qi-bond qi-'+tone},text);
        if(current) return R.cloneElement(card,{},line,...R.Children.toArray(card.props.children));
        return R.cloneElement(card,{title:R.createElement('span',{},card.props.title,line)});
      });
      const updated=R.cloneElement(list,{},...views);
      return current?R.cloneElement(base,{},...children.map(x=>x===list?updated:x)):updated;
    },base);
  });
}
// A local shortlist, keyed by life and formula. Distinct recipes for the
// same pill need different ingredients, even when the result is identical.
const gear='⚙︎';
const baseId=id=>id && typeof tt.itemBase==='function'?tt.itemBase(id):id;
let targetBook, itemNames, nameSource;
function lookupName(name) {
  if (!name) return;
  if (nameSource!==tt.content.items) {
    nameSource=tt.content.items;
    itemNames=new Map();
    for (const it of nameSource.values()) {
      if (!it.ten || !it.id) continue;
      const id=baseId(it.id);
      if (itemNames.has(it.ten) && itemNames.get(it.ten)!==id) itemNames.set(it.ten,null);
      else itemNames.set(it.ten,id);
    }
  }
  return itemNames.get(name.trim());
}
const craftGrades=['','Phàm','Hoàng','Huyền','Địa','Thiên','Tiên','Thần','Nghịch Thiên'];
const craftElements={kim:'Kim',moc:'Mộc',thuy:'Thủy',hoa:'Hỏa',tho:'Thổ',bang:'Băng',loi:'Lôi',am:'Ám',phong:'Phong'};
function sideName(slot) {
  const kind={yeu_tai:'Yêu tài',linh_duoc:'Linh dược',nguyen_lieu:'Nguyên liệu'}[slot.loai]||'Nguyên liệu';
  const el=slot.he?.map(e=>craftElements[e]||e).join('/');
  return [kind,el?'hệ '+el:'',slot.pham>1?(craftGrades[slot.pham]||slot.pham)+'+':''].filter(Boolean).join(' ');
}
// Craft preview and consumption both use exact pouch IDs, including locked
// items. Two compatible herbs do not make one stack for a secondary slot.
function qiFits(row,id) {
  if(!id||!row)return false;
  if(row.id)return row.id===id;
  if(!row.slot)return false;
  const fits=tt.core.index.fitsSide??tt.core.index.hopPhu;
  return !!fits?.(tt.content.items.get(id),row.slot);
}
function qiRecipeNeeds(run,dp,batches=1,picks={},only=null) {
  if(typeof dp==='string')dp=tt.content.donPhuong.get(dp);
  if(!dp)return [];
  const items=tt.content.items, bag=run?.nhanVat?.tuiDo??{};
  const times=Number.isFinite(batches)?Math.max(1,Math.floor(batches)):1;
  const main=new Map();
  for(const {id,so} of dp.chu??[])main.set(id,(main.get(id)||0)+(so||1));
  const rows=Array.from(main,([id,n])=>({key:id,id,need:n*times}));
  for(const [index,slot] of (dp.phu??[]).entries()) {
    const key='side:'+index,pin=picks?.[key]||picks?.phu?.[index];
    rows.push({key,slot,id:qiFits({slot},pin)?pin:null,need:(slot.so||1)*times});
  }
  const catalyst=picks?.catalyst||picks?.dan;
  if(catalyst&&['linh_duoc','yeu_tai'].includes(items.get(catalyst)?.loai))
    rows.push({key:'catalyst',id:catalyst,need:times});
  const used=new Map();
  const left=id=>Math.max(0,(bag[id]||0)-(used.get(id)||0));
  const apply=(row,id)=>{
    row.name=row.id?(items.get(row.id)?.ten||row.id):sideName(row.slot);
    row.have=id?left(id):0;
    row.owned=id?bag[id]||0:0;
    row.locked=!!id&&!!run?.nhanVat?.lockedItems?.includes(id);
    if(id&&(!only||only.includes(row.key)))used.set(id,(used.get(id)||0)+row.need);
  };
  // Reserve all named items before checking flexible slots. Some formulas
  // accept the very same plant in both their main and secondary slots.
  for(const row of rows)if(row.id)apply(row,row.id);
  for(const row of rows)if(!row.id) {
    let best=null,amount=0;
    for(const id of Object.keys(bag)) {
      const stock=left(id);
      if(stock>amount&&qiFits(row,id)){best=id;amount=stock}
    }
    row.bestId=best;
    apply(row,best);
  }
  return rows;
}
// Flat list of tracked rows => row object to combined stock summary.
// An unpinned slot can draw from one remaining stack. Allocate narrower
// choices first. This is a shopping estimate and never reserves game items.
function qiSharedNeeds(run,rows) {
  const bag=run?.nhanVat?.tuiDo??{},byId=new Map(),result=new Map(),open=[];
  const add=(row,id)=>{
    let total=byId.get(id);
    if(!total){
      total={id,need:0,have:bag[id]||0,count:0};
      byId.set(id,total);
    }
    total.count++;
    total.need+=row.need;
    total.missing=Math.max(0,total.need-total.have);
    result.set(row,total);
  };
  for(const row of rows) {
    if(row.id)add(row,row.id);
    else if(row.slot)open.push({row,choices:Object.keys(bag).filter(id=>bag[id]>0&&qiFits(row,id))});
  }
  const exhausted=new Set();
  const left=id=>exhausted.has(id)?0:Math.max(0,bag[id]-(byId.get(id)?.need||0));
  open.sort((a,b)=>a.choices.length-b.choices.length||b.row.need-a.row.need);
  for(const {row,choices} of open) {
    let id=null,have=0;
    for(const choice of choices) {
      const n=left(choice);
      if(have<row.need?n>have:n>=row.need&&n<have){id=choice;have=n}
    }
    if(have>=row.need)add(row,id);
    else {
      // A short flexible slot can be filled by a different item. Do not
      // turn that gap into a demand for the main ingredient by name.
      if(have)exhausted.add(id);
      result.set(row,{id:null,need:row.need,have,missing:row.need-have,count:1});
    }
  }
  return result;
}
// Preview each familiar's next ritual, even if the owner still needs a realm.
// Only the game can approve an evolution. Optional aids and Gu sacrifices
// are not prerequisites, and none are selected on the player's behalf.
function qiPetNeeds(run) {
  const owner=run?.nhanVat;
  if(!owner?.familiars?.length)return [];
  const api=tt.core, data=tt.content, fam=api['familiar/familiar'];
  const growth=api['familiar/growth'], form=api['familiar/transform'];
  const train=api['familiar/refine'], realms=api['kernel/realms'];
  // Match the exact ritual check, which excludes meridian placements. The
  // game uses a separate, unlocked pool of foods for bloodline training.
  const count=id=>Math.max(0,api['character/tui_do'].soTrongTui(owner,id));
  const label=id=>data.items.get(id)?.ten||id;
  const result=[];
  for(const p of owner.familiars){
    if(!p||p.buried||!['linh_thu','thu','trung'].includes(p.kind)||!data.enemies.has(p.template))continue;
    safe('kế hoạch nuôi ngự linh',()=>{
      const next=p.realm+1, max=next>(realms?.CANH_GIOI_MAX??5);
      const human=!max&&form?.needsTransform?.(p);
      const preview=owner.canhGioi>=next?owner:{...owner,canhGioi:next};
      const notes=[p.kind==='trung'?'Trùng':p.kind==='thu'?'Ngự thú':'Linh thú',
        max?'Cảnh giới tối cao':growth.isBottleneck(p)?'Đã chạm bình cảnh':'Đang trưởng thành'];
      if(!max&&owner.canhGioi<next)notes.push('Ngươi cần đạt '+(realms?.canhGioi?.(next)?.ten||'cảnh giới '+next));
      const training=safe('ước tính chi phí nâng tư chất',()=>{
        if(!train?.refineLock||train.refineLock(p,data))return;
        const need=train.refineThreshold(p,data)-train.refinePoints(p);
        if(need<=0)return;
        const have=train.treatItems(data,owner,p).reduce((sum,id)=>sum+count(id),0);
        const cost=fam.feedStone(p.realm)*need;
        return 'Nâng tư chất · '+have+'/'+need+' phần thức ăn'+(cost?' + '+cost+' linh thạch':'');
      });
      if(training)notes.push(training);
      const paths=max?[]:growth.evolveBranches(data,p);
      // A familiar with no branch still has a ritual in its current form.
      if(!max&&!paths.length)paths.push(null);
      const branches=paths.map(path=>{
        const plan=human?form.transformPlan(data,preview,p,path?.id):null;
        const need={...(plan?.materials??growth.evolveMaterials(data,preview,p,path))};
        const relics=human?(plan?.relics??form.transformRelics(data,p)):[];
        const single=relics.length===1?relics[0]:null;
        // A required core may also be the relic. It costs one extra copy.
        if(single)need[single]=(need[single]||0)+1;
        const rows=Object.entries(need).map(([id,qty])=>({
          id,name:label(id),have:count(id),need:qty,
          note:[id===single?(qty>1?'Đã tính cả 1 vật quý':'Vật quý để hóa hình'):'',
            owner.lockedItems?.includes(id)?'Đã khóa':''].filter(Boolean).join(' · ')
        }));
        if(human&&!single)rows.push({
          id:null,name:relics.map(label).join(' hoặc ')||'Không có vật quý phù hợp',
          have:relics.reduce((sum,id)=>sum+Math.max(0,count(id)-(need[id]||0)),0),
          need:1,note:'Vật quý để hóa hình · chọn một'
        });
        const stones=plan?.stone??fam.ritualStone(growth.evolvedRealm(data,preview,p,path?.id));
        if(stones>0)rows.push({id:null,name:'Linh thạch',have:owner.linhThach??0,need:stones});
        const target=path&&data.enemies.get(path.id)?.ten;
        return {key:path?.id||'self',name:target||(human?'Hóa hình':'Tiến hóa'),
          note:human&&target?'Hóa hình':'',rows};
      });
      result.push({key:p.id,name:fam.familiarName(data,p),note:notes.join(' · '),branches});
    });
  }
  return result;
}
// Each life keeps its own list. Old previews stored an array of recipe IDs.
// A null selection means every mandatory slot, even after a game update.
let qiRevision=0;
const qiWatchers=new Set(),qiListen=fn=>{qiWatchers.add(fn);return ()=>qiWatchers.delete(fn)};
const qiVersion=()=>qiRevision;
const qiBatch=n=>Number.isFinite(+n)?Math.max(1,Math.min(999,Math.trunc(+n))):1;
const qiFormula=dp=>tt.content.donPhuong.get(typeof dp==='string'?dp:dp?.id);
function formulaType(dp) {
  return ({luyen_dan:'Luyện đan',che_phu:'Chế phù',luyen_bao:'Luyện bảo',tran_phap:'Trận pháp'})[dp?.nghe];
}
const qiName=dp=>tt.content.items.get(dp.ra)?.ten||dp.ten;
function qiVariant(dp){
  const text=dp.ten?.match(/\((.+)\)\s*$/)?.[1];
  return text||'';
}
function targets(run) {
  if(!run?.nhanVat||run.ketThuc)return;
  const key=visitKey(run).replace('.visits.1.','.targets.2.');
  if(targetBook?.key===key)return targetBook;
  const entries=new Map(),routes=new Map();
  const book={key,entries,routes};
  safe('đọc danh sách theo dõi',()=>{
    const current=localStorage.getItem(key);
    const raw=JSON.parse(current??localStorage.getItem(key.replace('.targets.2.','.targets.1.'))??'[]');
    const list=Array.isArray(raw)?raw.map(id=>[id,{}]):raw.entries;
    if(Array.isArray(list))for(const row of list){
      if(!Array.isArray(row)||typeof row[0]!=='string'||!row[1])continue;
      const [id,record]=row;
      const only=Array.isArray(record.only)?record.only.filter(k=>typeof k==='string'):null;
      const picks={};
      if(record.picks)for(const [k,v] of Object.entries(record.picks)){
        if((/^side:\d+$/.test(k)||k==='catalyst')&&typeof v==='string')picks[k]=v;
      }
      entries.set(id,{batches:qiBatch(record.batches??1),only,picks});
    }
    if(Array.isArray(raw.routes))for(const row of raw.routes)if(Array.isArray(row)&&row.length===2)routes.set(...row);
  });
  return targetBook=book;
}
function qiSaveBook(book){
  if(!book||targets(tt.state().run)!==book)return;
  try{
    localStorage.setItem(book.key,JSON.stringify({entries:[...book.entries],routes:[...book.routes]}));
    book.temporary=false;
  }catch{book.temporary=true}
  cached=null;qiRevision++;
  for(const fn of [...qiWatchers])safe('làm mới danh sách theo dõi',fn);
  safe('dấu nguyên liệu luyện chế',decorateItems);
}
function qiSelection(dp,batches=1){
  const run=tt.state().run, book=targets(run),formula=qiFormula(dp);
  if(!book||!formulaType(formula))return;
  const saved=book.entries.get(formula.id);
  const entry=saved?{...saved,picks:{...saved.picks}}:{batches:qiBatch(batches),only:[],picks:{}};
  const rows=qiRecipeNeeds(run,formula,entry.batches,entry.picks);
  const on=new Set(rows.filter(row=>!entry.only||entry.only.includes(row.key)).map(r=>r.key));
  return {book,formula,entry,rows,on};
}
function qiCommit(s){
  const {book,formula,entry,on}=s;
  if(!on.size)book.entries.delete(formula.id);
  else{
    for(const k in entry.picks)if(!on.has(k))delete entry.picks[k];
    const rows=qiRecipeNeeds(tt.state().run,formula,entry.batches,entry.picks);
    entry.only=rows.every(r=>on.has(r.key))?null:[...on];
    book.entries.set(formula.id,entry);
  }
  qiSaveBook(book);
}
function qiRecipeState(dp) {
  const s=qiSelection(dp);
  if(!s?.on.size)return 'none';
  return s.rows.every(r=>s.on.has(r.key))?'all':'some';
}
function qiItemTracked(dp,id){return qiSelection(dp)?.on.has(id)??false}
function qiToggleRecipe(dp,batches=1) {
  const s=qiSelection(dp,batches);
  if(!s)return;
  if(s.on.size&&s.rows.every(r=>s.on.has(r.key)))s.on.clear();
  else s.rows.forEach(r=>s.on.add(r.key));
  qiCommit(s);
}
function qiToggleItem(dp,id,batches=1){
  const s=qiSelection(dp,batches);
  if(!s||!s.rows.some(r=>r.key===id))return;
  if(s.on.has(id))s.on.delete(id);else s.on.add(id);
  qiCommit(s);
}
function qiIsPick(dp,key,id){
  const s=qiSelection(dp);
  return !!(id&&s?.on.has(key)&&s.entry.picks[key]===id);
}
function qiTogglePick(dp,key,id,batches=1){
  const s=qiSelection(dp,batches);
  if(!s||!id||!(key==='catalyst'||/^side:\d+$/.test(key)))return;
  if(s.entry.picks[key]===id){
    delete s.entry.picks[key];
    if(key==='catalyst')s.on.delete(key);
  }else{
    const rows=qiRecipeNeeds(tt.state().run,s.formula,s.entry.batches,{...s.entry.picks,[key]:id});
    if(!rows.some(r=>r.key===key&&r.id===id))return;
    s.entry.picks[key]=id;s.on.add(key);
  }
  qiCommit(s);
}
function forCrafts(book){
  if(!book?.entries.size)return;
  const tracked=[];
  for(const [id] of book.entries){
    const s=qiSelection(id);
    if(s)tracked.push({name:qiName(s.formula),rows:s.rows.filter(r=>s.on.has(r.key)),batches:s.entry.batches});
  }
  const memo=new Map();
  return id=>{
    if(!id)return;
    if(memo.has(id))return memo.get(id);
    const lines=[];
    for(const g of tracked){
      const hits=g.rows.filter(row=>qiFits(row,id));
      if(!hits.length)continue;
      for(const named of [true,false]){
        const n=hits.reduce((sum,row)=>sum+(!!row.id===named?row.need:0),0);
        if(n)lines.push(gear+' '+g.name+' · '+(named?'':'Có thể dùng làm phụ liệu · ')+
          'Cần '+n+' cho '+g.batches+' mẻ');
      }
    }
    const detail=lines.join('\n');memo.set(id,detail);return detail;
  };
}
function qiPlan(run,book) {
  const groups=[],selected=[],available=new Set(run.nhanVat.donPhuong||[]);
  for(const [id,entry] of book.entries){
    const dp=qiFormula(id);
    if(!formulaType(dp))continue;
    const rows=qiRecipeNeeds(run,dp,entry.batches,entry.picks,entry.only);
    for(const row of rows){
      row.on=!entry.only||entry.only.includes(row.key);
      row.note=[row.key==='catalyst'?'Dẫn dược':row.slot?(row.id?'Phụ liệu đã ghim':row.bestId?'Dùng '+herbName(row.bestId):'Dùng một loại phù hợp'):'',
        row.locked?'Đã khóa':''].filter(Boolean).join(' · ');
    }
    const on=rows.filter(r=>r.on);selected.push(...on);
    const partial=on.length<rows.length;
    const meta=[qiVariant(dp),!available.has(id)?'Chưa học':'',partial?'Theo dõi '+on.length+'/'+rows.length:'',
      entry.batches+' mẻ'].filter(Boolean).join(' · ');
    if(!partial&&dp.linh_thach){
      const fee={id:null,name:'Linh thạch',need:entry.batches*dp.linh_thach,have:run.nhanVat.linhThach||0,on:true,cost:true};
      rows.push(fee);selected.push(fee);
    }
    groups.push({key:id,name:qiName(dp),note:meta,dp,rows,entry,partial});
  }
  const pets=safe('nguyên liệu cho ngự linh',()=>qiPetNeeds(run),[]);
  for(const pet of pets){
    const branch=pet.branches.find(b=>b.key===book.routes.get(pet.key))??pet.branches[0];
    const rows=branch?.rows??[];
    for(const row of rows)row.on=true;
    selected.push(...rows);
    groups.push({...pet,pet:true,branch,rows});
  }
  const totals=qiSharedNeeds(run,selected),money=selected.filter(r=>!r.id&&r.name==='Linh thạch');
  const coins={id:null,have:run.nhanVat.linhThach||0,need:money.reduce((v,r)=>v+r.need,0),count:money.length};
  coins.missing=Math.max(0,coins.need-coins.have);
  const shortages=new Map();
  for(const row of selected){
    const total=money.includes(row)?coins:totals.get(row)??{...row,count:1,missing:Math.max(0,row.need-row.have)};
    if(!row.slot&&row.id&&row.owned==null&&row.have<total.have){
      total.have=row.have;total.missing=Math.max(0,total.need-total.have);
    }
    row.total=total;
    if(row.slot&&!row.id){
      row.have=total.have;
      row.note=(total.id?'Dùng '+herbName(total.id):'Dùng một loại phù hợp')+
        (total.id&&run.nhanVat.lockedItems?.includes(total.id)?' · Đã khóa':'');
    }
    row.short=total.missing;
    if(row.short>0)shortages.set(total,total.id?herbName(total.id):row.name);
  }
  for(const g of groups){
    for(const r of g.rows)if(r.on)r.short=Math.max(r.short||0,r.total.missing);
    g.missing=g.rows.filter(r=>r.on&&r.short).length;
  }
  return {groups,pets,shortages};
}
// The map has a native mod panel. Crafting and markets sit above that panel,
// so shortcuts reuse its contents in a modal and keep the active recipe open.
function qiNode(parent,tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  parent.append(el);
  return el;
}
function qiButton(parent,text,click,cls='qi-btn'){
  const b=qiNode(parent,'button',cls,text);b.type='button';b.onclick=click;return b;
}
function qiSelect(parent,label,options,value,change,cls='qi-input'){
  const select=qiNode(parent,'select',cls);select.setAttribute('aria-label',label);
  for(const [id,name] of options)qiNode(select,'option','',name).value=id;
  select.value=value;select.onchange=()=>change(select.value);
  return select;
}
function qiCheck(parent,label,value,change){
  const l=qiNode(parent,'label','qi-check');
  const b=qiNode(l,'input');b.type='checkbox';b.checked=value;
  l.append(label);b.onchange=()=>change(b.checked);return b;
}
function qiModal(title,mount){
  if(document.querySelector('dialog.qi-popup'))return;
  const d=qiNode(document.body,'dialog','qi-popup');
  d.setAttribute('aria-label',title);
  const header=qiNode(d,'div','qi-popup-head');
  qiNode(header,'b','',title);
  const close=qiButton(header,'',()=>d.close(),'qi-close');
  close.setAttribute('aria-label','Đóng '+title);
  for(const event of ['keydown','keyup','wheel','pointerdown','click'])d.addEventListener(event,e=>e.stopPropagation());
  d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
  const host=qiNode(d,'div');
  let off;
  d.onclose=()=>{off?.();d.remove()};
  try{d.showModal();off=mount(host,d)}
  catch(err){d.remove();throw err}
}
function qiOpenTracker(seed){
  safe('lối tắt danh sách theo dõi',()=>qiModal('Theo dõi và giao hàng',root=>mountTargets(root,null,seed)));
}
const qiNorm=text=>String(text||'').toLowerCase().replace(/đ/g,'d').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function mountTargets(root,api,seed){
  let run=tt.state().run;
  const book=targets(run);
  if(!book){root.textContent='Hãy tải nhân vật để xem nguyên liệu đang theo dõi.';return}
  const panel=qiNode(root,'section','qi-targets');
  const tabs=qiNode(panel,'div','qi-modes');
  const filters=qiNode(panel,'div','qi-controls');
  const list=qiNode(panel,'div','qi-results');
  const data=tt.content,items=data.items;
  let mode=seed?.standing?'Logistics':seed?'Orders':'Tracked',kind='All groups',type='All crafts',term='',learned=false,missing=false,edit=null,limit=18,shopping=false;
  let order=seed||{},jump=false;
  const recipes=[...data.donPhuong.values()].filter(dp=>formulaType(dp)&&items.has(dp.ra));
  const searchIndex=new Map(recipes.map(dp=>[dp.id,qiNorm([dp.ten,qiName(dp),...dp.chu.map(p=>herbName(p.id)),...(dp.phu||[]).map(sideName)].join(' '))]));
  const views=['Tracked','Recipes','Orders','Logistics'];
  function switchTo(name){
    if(mode!==name){mode=name;edit=null;jump=true;render()}
  }
  const buttons=views.map(name=>qiButton(tabs,{Tracked:'Theo dõi',Recipes:'Bí phương',Orders:'Đơn hàng',Logistics:'Hậu cần'}[name],()=>switchTo(name)));
  function browse(){
    const known=new Set(run.nhanVat.donPhuong||[]);
    const search=qiNode(filters,'input','qi-input qi-find');
    search.type='search';search.value=term;search.placeholder='Tìm bí phương hoặc nguyên liệu';
    search.setAttribute('aria-label',search.placeholder);
    const bar=qiNode(filters,'div','qi-filters');
    const options=['All crafts','Luyện đan','Chế phù','Luyện bảo','Trận pháp'];
    qiSelect(bar,'Nghề',options.map(n=>[n,n==='All crafts'?'Tất cả các nghề':n]),type,v=>{type=v;reset()});
    qiCheck(bar,'Chỉ hiện bí phương đã học',learned,v=>{learned=v;reset()});
    const count=qiNode(filters,'div','qi-stat qi-note');
    function reset(){limit=18;list.scrollTop=0;results()}
    function results(){
      const q=qiNorm(term.trim());
      const visible=recipes.filter(dp=>(type==='All crafts'||formulaType(dp)===type)&&(!learned||known.has(dp.id))&&(!q||searchIndex.get(dp.id).includes(q)))
        .sort((a,b)=>Number(known.has(b.id))-Number(known.has(a.id))||items.get(a.ra).pham_cap-items.get(b.ra).pham_cap||qiName(a).localeCompare(qiName(b),'vi-VN'));
      count.textContent=visible.length+' bí phương · Trong túi / cần cho 1 mẻ';
      const scroll=list.scrollTop;list.replaceChildren();
      for(const dp of visible.slice(0,limit)){
        const state=qiRecipeState(dp),title=qiName(dp);
        const b=qiButton(list,'',()=>qiToggleRecipe(dp),'qi-recipe');
        b.dataset.recipe=dp.id;b.setAttribute('aria-pressed',state==='some'?'mixed':String(state==='all'));
        const top=qiNode(b,'span','qi-ghead');
        qiNode(top,'span','qi-output',title);
        qiNode(top,'span','qi-action',state==='all'?'✓ Bỏ theo dõi':state==='some'?'Theo dõi tất cả':'+ Theo dõi');
        qiNode(b,'span','qi-meta',[formulaType(dp),craftGrades[items.get(dp.ra).pham_cap],known.has(dp.id)?'Đã học':'Chưa học',qiVariant(dp)].filter(Boolean).join(' · '));
        const text=qiRecipeNeeds(run,dp).map(r=>r.name+' '+r.have+'/'+r.need);
        if(dp.linh_thach)text.push(dp.linh_thach+' linh thạch');
        qiNode(b,'span','qi-parts',text.join(' · '));
      }
      if(!visible.length)qiNode(list,'p','qi-empty','Không tìm thấy. Thử nguyên liệu hoặc nghề khác.');
      if(visible.length>limit)qiButton(list,'Xem thêm',()=>{limit+=18;results()});
      list.scrollTop=scroll;
    }
    search.oninput=()=>{term=search.value;reset()};
    results();
  }
  function drawGroup(g,elsewhere){
    const editing=edit===g.key, box=qiNode(list,'section','qi-group'+(g.pet?' qi-pet':''));
    box.dataset.group=g.key;
    const head=qiNode(box,'div','qi-ghead');
    qiNode(head,'strong','qi-headtext',g.name);
    if(!g.pet)qiButton(head,editing?'Xong':'Sửa',()=>{edit=editing?null:g.key;render()},'qi-link qi-x').setAttribute('aria-label',(editing?'Sửa xong ':'Sửa ')+g.name);
    if(g.note)qiNode(box,'span','qi-meta',g.note);
    if(g.pet&&g.branch){
      if(g.branches.length>1){
        qiSelect(box,'Hướng tiến hóa của '+g.name,g.branches.map(b=>[b.key,'→ '+b.name]),g.branch.key,key=>{
          book.routes.set(g.key,key);qiSaveBook(book)
        },'qi-route');
      }else qiNode(box,'div','qi-meta qi-ok','→ '+[g.branch.name,g.branch.note].filter(Boolean).join(' · '));
    }
    if(editing&&!g.pet){
      const bar=qiNode(box,'div','qi-editor');
      const change=n=>{g.entry.batches=qiBatch(n);qiSaveBook(book)};
      qiNode(bar,'span','','Số mẻ');
      qiButton(bar,'−',()=>change(g.entry.batches-1)).disabled=g.entry.batches<=1;
      const field=qiNode(bar,'input','qi-input');field.value=g.entry.batches;field.inputMode='numeric';field.setAttribute('aria-label','Số mẻ của '+g.name);
      field.onchange=()=>{if(/^\d+$/.test(field.value)&&Number(field.value)!==g.entry.batches)change(field.value);else field.value=g.entry.batches};
      field.onkeydown=e=>{if(e.key==='Enter')field.blur()};
      qiButton(bar,'+',()=>change(g.entry.batches+1)).disabled=g.entry.batches>=999;
    }
    const body=qiNode(box,'div');
    for(const row of g.rows){
      if(!editing&&(!row.on||missing&&!row.short))continue;
      const unit=qiNode(body,'div','qi-unit');
      const line=qiNode(unit,'div','qi-ghead');
      if(editing&&!row.cost&&!g.pet)qiCheck(line,row.name,row.on,()=>qiToggleItem(g.dp,row.key));
      else qiNode(line,'span','',row.name);
      const amount=qiNode(line,'span','qi-amount'+(row.on?(row.short?' qi-short':' qi-ok'):' qi-meta'),row.have.toLocaleString('vi-VN')+' / '+row.need.toLocaleString('vi-VN'));
      if(row.on){
        const both=row.total?.count>1;
        const needed=both?'Dùng chung · '+row.total.have.toLocaleString('vi-VN')+' / '+row.total.need.toLocaleString('vi-VN'):'';
        const deficit=row.short?'Thiếu '+row.short.toLocaleString('vi-VN'):'';
        if(!row.short)amount.prepend('✓ ');
        const status=[needed,deficit].filter(Boolean).join(' · ');
        if(status)qiNode(unit,'div','qi-stat '+(row.short?'qi-short':'qi-ok'),status);
      }
      if(row.note)qiNode(unit,'div','qi-pick-info',row.note);
      if(row.id&&row.on&&row.short&&elsewhere.has(row.id))qiNode(unit,'div','qi-pick-info qi-ok',elsewhere.get(row.id).join(' · '));
      if(editing&&row.slot&&row.id)qiButton(unit,'Dùng bất kỳ loại nào phù hợp',()=>qiTogglePick(g.dp,row.key,row.id),'qi-link');
    }
    if(editing&&!g.pet){
      const actions=qiNode(box,'div','qi-batch-actions');
      if(g.partial)qiButton(actions,'Theo dõi tất cả',()=>qiToggleRecipe(g.dp));
      qiButton(actions,'Bỏ theo dõi bí phương',()=>{book.entries.delete(g.dp.id);edit=null;qiSaveBook(book)},'qi-btn qi-remove');
    }
  }
  function overview(){
    const {groups,pets,shortages}=qiPlan(run,book);
    const recipeCount=groups.length-pets.length;
    const bar=qiNode(filters,'div','qi-filters');
    qiSelect(bar,'Xem nhóm',[['All groups','Tất cả các nhóm'],['Recipes','Bí phương ('+recipeCount+')'],['Familiars','Ngự linh ('+pets.length+')']],kind,v=>{kind=v;edit=null;jump=true;render()});
    qiCheck(bar,'Chỉ hiện món thiếu',missing,v=>{missing=v;edit=null;jump=true;render()});
    const line=qiNode(filters,'div','qi-stat qi-note');
    qiNode(line,'span','',recipeCount+' bí phương · '+pets.length+' ngự linh');
    qiNode(line,'b','','Trong túi / cần');
    const elsewhere=safe('số lượng trong kho',()=>qiOtherStock(run),new Map());
    if(shortages.size){
      const details=qiNode(list,'details','qi-shopping');details.open=shopping;
      qiNode(details,'summary','','Cần mua · Thiếu '+shortages.size+' loại');
      details.ontoggle=()=>{if(details.isConnected)shopping=details.open};
      qiNode(details,'div','qi-note','Tổng số còn thiếu của mọi nhóm. Chỉ tính đồ trong túi, chưa tính đồ trong kho và hàng đang giao.');
      for(const [v,name] of shortages){
        const el=qiNode(details,'div','qi-tot');
        const left=qiNode(el,'div');
        qiNode(left,'b','',name+' ×'+v.missing.toLocaleString('vi-VN'));
        if(elsewhere.has(v.id))qiNode(left,'div','qi-pick-info qi-ok',elsewhere.get(v.id).join(' · '));
      }
    }
    const shown=groups.filter(g=>(kind==='All groups'||(kind==='Familiars')===!!g.pet)&&(!missing||g.missing||edit===g.key));
    let label;
    for(const g of shown){
      const section=g.pet?'Ngự linh':'Bí phương';
      if(section!==label){label=section;qiNode(list,'div','qi-subhead',section)}
      drawGroup(g,elsewhere);
    }
    if(!shown.length&&missing&&groups.length)qiNode(list,'p','qi-empty','Các nhóm đang xem không thiếu gì.');
    if(!recipeCount&&kind!=='Familiars'){
      qiNode(list,'div','qi-note','Trong mục Luyện chế, chọn theo dõi cả bí phương hoặc chạm vào từng nguyên liệu. Cũng có thể lên kế hoạch trước tại đây.');
      qiButton(list,'Xem bí phương',()=>switchTo('Recipes'));
    }
    if(!pets.length&&kind==='Familiars')qiNode(list,'div','qi-note','Linh thú, ngự thú và trùng của ngươi sẽ tự hiện ở đây.');
    if(groups.length)qiNode(list,'div','qi-note','Chỉ tính nguyên liệu đang theo dõi. Hãy kiểm tra riêng yêu cầu về trang bị và cảnh giới.');
    if(book.temporary)qiNode(list,'div','qi-short','Không thể lưu trên thiết bị. Thay đổi chỉ có hiệu lực trong phiên này.');
  }
  function render(){
    if(targets(tt.state().run)!==book){panel.textContent='Mở lại danh sách theo dõi cho nhân vật mới.';return}
    const pos=jump?0:list.scrollTop;jump=false;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(views[i]===mode)));
    filters.replaceChildren();list.replaceChildren();
    if(mode==='Recipes')browse();
    else if(mode==='Orders')qiOrderForm(list,order,render);
    else if(mode==='Logistics')qiStandingForm(list,book,order,render);
    else overview();
    list.scrollTop=pos;
  }
  for(const name of ['keydown','keyup'])panel.addEventListener(name,e=>{if(e.key!=='Escape')e.stopPropagation()});
  render();
  const stop=qiListen(render);
  const off=tt.subscribe(()=>{
    if(!panel.isConnected||tt.state().run===run)return;
    run=tt.state().run;
    safe('cập nhật danh sách theo dõi',render);
  });
  return ()=>{stop();off?.();panel.remove()};
}
// Keep the game's recipe selection, previews and source hints. Use the real
// formula and item keys, including when two recipes craft the same item.
function setupTrackingUI(handle) {
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  const page='hud/screens/ManLuyenChe',main='hud/screens/craft/MainIngredients';
  const files=handle.patchable('hud/');
  const has=(file,name)=>files.some(f=>f.path===file&&f.names?.includes(name));
  if(!has(page,'KhungLuyenChe'))return;
  const ui=tt.src,Card=ui['hud/ui/ItemCard']?.ItemCard,useTip=ui['hud/ui/Tip']?.useTip;
  const useTracking=()=>R.useSyncExternalStore(qiListen,qiVersion,qiVersion);
  const btn=(name,caption,onClick,pressed,attrs={})=>h('button',{
    type:'button',className:'qi-watch '+name,onClick,'aria-pressed':pressed,...attrs
  },caption);
  function Controls({dp,batches}) {
    useTracking();
    return safe('nút theo dõi bí phương',()=>{
      const state=qiRecipeState(dp),all=state==='all',some=state==='some';
      return h('div',{className:'qi-tracking-bar'},
        btn('qi-track-recipe',all?'✓ Bỏ theo dõi bí phương':some?'Theo dõi tất cả':'+ Theo dõi bí phương',
          ()=>qiToggleRecipe(dp,batches),all),
        some&&h('small',{},'Một phần'),
        btn('qi-tracker-open','Danh sách',()=>qiOpenTracker()));
    });
  }
  function Pin({dp,batches,slot,id}) {
    useTracking();
    return safe('chọn nguyên liệu',()=>{
      const selected=qiIsPick(dp,slot,id),label=tt.content.items.get(id)?.ten||id;
      return btn('qi-track-pick',selected?'Bỏ ghim':'Ghim',()=>qiTogglePick(dp,slot,id,batches),selected,
        {'aria-label':(selected?'Bỏ ghim ':'Ghim ')+label+' cho bí phương này'});
    });
  }
  // A native hover tip dismisses itself before a touch can reach a control.
  // Render the same item card inline on tap and keep the native long press.
  function Ingredients({dp,batches,rows,source}) {
    const [open,setOpen]=R.useState(null),ref=R.useRef(null);
    const tip=useTip?.();
    useTracking();
    R.useLayoutEffect(()=>{
      if(!open||!ref.current)return;
      const hasBrew=safe('vị trí thẻ ủ rượu và sao trà',()=>qiBrewHints(open).length>0,false);
      ref.current.scrollIntoView?.({block:hasBrew?'start':'nearest',inline:'nearest'});
    },[open]);
    return safe('nguyên liệu của bí phương',()=>{
      const choices=rows.map(row=>{
        const id=row?.key,it=id&&tt.content.items.get(id);
        if(!it||!dp.chu.some(c=>c.id===id))return row;
        const active=id===open;
        const toggle=e=>{
          tip?.hide?.();
          row.props.onClick?.(e);
          setOpen(active?null:id);
        };
        return clone(row,{
          className:row.props.className+' qi-ingredient'+(active?' qi-selected':''),
          'aria-expanded':active,'data-qi-material':id,onClick:toggle,
          ...(row.type==='span'?{role:'button',tabIndex:0,onKeyDown:e=>{
            if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(e)}
          }}:{})
        });
      });
      const item=open&&tt.content.items.get(open),part=dp.chu.find(c=>c.id===open);
      let card=null;
      if(item&&part){
        const tracked=qiItemTracked(dp,open);
        const count=qiCraftAvailable(open),need=(part.so||1)*batches;
        const close=e=>{rows.find(r=>r?.key===open)?.props?.onClick?.(e);setOpen(null)};
        card=h('div',{className:'qi-ingredient-card',role:'group','aria-label':item.ten},
          h('div',{className:'qi-ingredient-actions',ref},
            btn('qi-track-item',tracked?'✓ Bỏ theo dõi nguyên liệu':'+ Theo dõi nguyên liệu',
              ()=>qiToggleItem(dp,open,batches),tracked),
            h('span',{className:count<need?'chu-do':'',title:'Hiện có / cần'},count+' / '+need),
            btn('qi-ingredient-close','×',close,undefined,{'aria-label':'Đóng chi tiết nguyên liệu'})),
          Card?h(Card,{it:item}):h('b',{},item.ten));
      }
      return h(R.Fragment,{},choices,card,source);
    },h(R.Fragment,{},rows,source));
  }
  if(has(main,'MainIngredients'))handle.patch(main,'MainIngredients',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiBatches)return tree;
    return safe('danh sách nguyên liệu',()=>{
      const [rows,source]=tree.props.children;
      if(!Array.isArray(rows))return tree;
      return h(Ingredients,{key:props.recipe.id,dp:props.recipe,batches:props.qiBatches,rows,source});
    },tree);
  });
  if(has(page,'PhuLieuRow'))handle.patch(page,'PhuLieuRow',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiPin||!props.value)return tree;
    return safe('chọn phụ liệu',()=>{
      const [dt,dd]=tree.props.children;
      return clone(tree,{},dt,clone(dd,{},dd.props.children,h(Pin,{...props.qiPin,id:props.value})));
    },tree);
  });
  // Find and replace just the material list. Preserve native fragment and
  // array structure, keys and refs on sibling tabs, controls and footers.
  const cls=(el,name)=>el?.props?.className?.split?.(' ').includes(name);
  function scan(el,visit) {
    if(Array.isArray(el))return el.forEach(c=>scan(c,visit));
    if(R.isValidElement(el)&&!visit(el))scan(el.props.children,visit);
  }
  function swap(el,target,updated) {
    if(el===target)return updated;
    if(Array.isArray(el)){
      const rows=el.map(c=>swap(c,target,updated));
      return rows.some((r,i)=>r!==el[i])?rows:el;
    }
    if(!R.isValidElement(el))return el;
    const children=swap(el.props.children,target,updated);
    return children===el.props.children?el:clone(el,{children});
  }
  handle.patch(page,'KhungLuyenChe',original=>function(){
    const tree=original.apply(this,arguments);
    if(!tree||!live)return tree;
    return safe('theo dõi trong mục Luyện chế',()=>{
      let id,detail,batches=1;
      scan(tree,el=>{
        if(cls(el,'lc-ds')){
          scan(el,c=>{if(c.type==='li'&&cls(c.props.children,'dang-mo'))id=c.key});
          return true;
        }
        if(cls(el,'lc-chon')){detail=el;return true}
        if(cls(el,'lc-so-me'))batches=el.props.children?.[1]?.props?.value||1;
      });
      if(!detail||!Array.isArray(detail.props.children))return tree;
      const list=detail.props.children.find(el=>cls(el,'lc-lieu')),parts=list?.props.children;
      if(!Array.isArray(parts))return tree;
      const dd=parts[1],first=dd?.props?.children;
      const dp=first?.props?.recipe??tt.content.donPhuong.get(id);
      if(!dp?.id||!Array.isArray(dp.chu)||dd?.type!=='dd')return tree;
      const next=parts.slice();
      if(Array.isArray(first))next[1]=clone(dd,{},h(Ingredients,{key:dp.id,dp,batches,rows:first}));
      else if(first?.props?.recipe)next[1]=clone(dd,{},clone(first,{qiBatches:batches}));
      if(Array.isArray(parts[2]))next[2]=parts[2].map((el,i)=>el?.props?.value?
        clone(el,{qiPin:{dp,batches,slot:'side:'+i}}):el);
      const catalyst=parts[4]?.props?.children;
      if(parts[4]?.type==='dd'&&catalyst?.props?.value)
        next[4]=clone(parts[4],{},catalyst,h(Pin,{dp,batches,slot:'catalyst',id:catalyst.props.value}));
      const updated=clone(list,{children:next});
      const controls=h(Controls,{key:'qi-track-'+dp.id,dp,batches});
      const realm=qiPillBanner(tt.content.items.get(dp.ra));
      const children=detail.props.children.flatMap(el=>el===list?[controls,updated]:[el]);
      if(realm)children.unshift(realm);
      return swap(tree,detail,clone(detail,{children}));
    },tree);
  });
}
// Gameplay is opt-in on this device. The paid parcels themselves belong to
// the character save. Loading a backup also rolls back its charges and mail.
const qiDeliveryFlag=ID+'.delivery.1';
let qiCourier=false;
const qiDeliveryReady=()=>qiCourier;
const qiPackets=run=>run?.modData?.[ID]?.parcels??[];
const qiMaxOrders=()=>tt.core['encounter/shop/order'].MAX_ORDERS??3;
const qiDestLabel=(ctx,slot)=>ctx.world.info(slot)?.ten||slot;
function qiDestinations(ctx){
  const {run}=ctx,L=tt.core.index,tm=run.tongMon,targets=[];
  if(tm?.slot&&tm.slot===run.flags.mon_phai&&ctx.world.slotById.has(tm.slot)){
    const slot=tm.slot, capacity=L.sectStorageCapacity(tm.capBac);
    if(capacity>0)targets.push({
      key:JSON.stringify(['sect',slot,tm.namVao]),slot,type:'Quiet Room',name:'Tĩnh thất tông môn · '+qiDestLabel(ctx,slot),
      stock:tm.storage||{},room:id=>L.storageHasRoom(tm.storage||{},capacity,id),
      put(id,n){tm.storage??={};tm.storage[id]=(tm.storage[id]||0)+n}
    });
  }
  for(const slot of new Set(L.dongPhuCua(ctx))){
    const dp=L.dongPhuTai(ctx,slot);
    if(!clanEstate(ctx,slot,dp,L))continue;
    targets.push({key:JSON.stringify(['manor',slot,dp.namLap]),slot,type:'Mansion stash',name:'Kho phủ đệ · '+qiDestLabel(ctx,slot),
      stock:dp.kho,room:id=>L.khoConCho(dp,id),put(id,n){dp.kho[id]=(dp.kho[id]||0)+n}});
  }
  return targets;
}
function qiOtherStock(run){
  const map=new Map();
  function add(id,text){if(!map.has(id))map.set(id,[]);map.get(id).push(text)}
  read(ctx=>{
    for(const dest of qiDestinations(ctx)){
      for(const [id,n] of Object.entries(dest.stock))if(n>0)add(id,(dest.type==='Quiet Room'?'Tĩnh thất':'Kho phủ đệ')+' ×'+n);
    }
  });
  for(const p of [...qiPackets(run),...qiStanding(run).transit])add(p.itemId,(p.held?'Tạm giữ':'Đã đặt')+' ×'+p.qty);
  return map;
}
function qiReceipt(ctx,text,slot){
  tt.core.index.log(ctx,'Giao hàng · '+text,'system',undefined,{group:'nha',slot});
}
// Record the outcome with the delivery itself. The Journal rolls over, and
// time can pass several times before the world map is visible again.
const qiHistoryLimit=20,qiPlaceVI=to=>String(to??'').replace(/^Sect Quiet Room · /,'Tĩnh thất tông môn · ').replace(/^Mansion stash · /,'Kho phủ đệ · ');
function qiHistory(run){
  const rows=run?.modData?.[ID]?.receipts;
  return Array.isArray(rows)?rows:[];
}
function qiClosed(run,p,outcome){
  const {key,itemId,qty,total,from,to}=p;
  const receipt={key,itemId,qty,total,from,to,outcome,at:run.nam};
  return [receipt,...qiHistory(run)].slice(0,qiHistoryLimit);
}
// Acknowledgements belong to this device and character. Reading an alert
// never calls a game action, advances time, or clears native notifications.
let qiReadBook;
const qiNoticeId=p=>JSON.stringify([p.key,p.outcome||'held',p.at??p.due,p.itemId,p.qty,p.total,p.to]);
function qiReadState(run){
  const key=visitKey(run).replace('.visits.1.','.deliveryRead.1.');
  if(qiReadBook?.key!==key){
    const ids=safe('đọc thông báo giao hàng',()=>JSON.parse(localStorage.getItem(key)));
    qiReadBook={key,ids:new Set(Array.isArray(ids)?ids:[])};
  }
  return qiReadBook;
}
function qiUpdates(run){
  // A parcel that has left the hold queue must never prompt for space.
  const held=qiPackets(run).filter(p=>p.held);
  const rows=qiHistory(run).concat(held);
  if(!rows.length)return [];
  const book=qiReadState(run);
  return rows.filter(p=>!book.ids.has(qiNoticeId(p)));
}
function qiAcknowledge(book,rows){
  const run=tt.state().run;
  if(!run||book!==qiReadState(run))return;
  for(const p of rows)book.ids.add(qiNoticeId(p));
  const current=qiHistory(run).concat(qiPackets(run).filter(p=>p.held));
  book.ids=new Set(current.map(qiNoticeId).filter(k=>book.ids.has(k)));
  safe('lưu thông báo giao hàng',()=>localStorage.setItem(book.key,JSON.stringify([...book.ids])));
  updateDeliveryNotice();
}
function qiNoticeText(p){
  const item=herbName(p.itemId)+' ×'+p.qty;
  if(!p.outcome)return {kind:'hold',title:'Tạm hoãn giao hàng',item,detail:'Kho đã đầy · '+qiPlaceVI(p.to)};
  if(p.outcome==='delivered')return {kind:'success',title:'Đã giao hàng',item,detail:qiPlaceVI(p.to)};
  const reason={unavailable:'Cửa hàng không tìm được món này.',lost:'Không còn nơi nhận hàng.',
    cancelled:'Ngươi đã hủy đơn đang chờ chỗ trống.',missing:'Món này không còn nữa.'};
  return {kind:'refund',title:'Đã hoàn '+Number(p.total).toLocaleString('vi-VN')+' linh thạch',
    item,detail:reason[p.outcome]||'Đã hủy giao hàng.'};
}
function updateDeliveryNotice(){
  const card=document.querySelector(trialCard);
  if(!card)return;
  const run=tt.state().run;
  const alerts=run&&!run.ketThuc?qiUpdates(run):[];
  const old=card.querySelector(':scope > .qi-mail');
  if(!alerts.length){old?.remove();return}
  const current=alerts[0],book=qiReadState(run);
  const id=JSON.stringify([book.key,qiNoticeId(current),alerts.length]);
  if(old?.dataset.qiMail===id)return;
  const {kind,title,item,detail}=qiNoticeText(current);
  const row=document.createElement('section');
  row.className='qi-mail qi-mail-'+kind;
  row.dataset.qiMail=id;
  row.setAttribute('aria-label','Thông báo giao hàng');
  const open=qiButton(row,'',()=>qiOpenTracker({}),'qi-mail-open');
  const label=qiNode(open,'span','qi-mail-label');
  qiNode(label,'strong','',title);
  qiNode(label,'span','qi-mail-link',alerts.length>1?'Đơn hàng ('+alerts.length+') ›':'Đơn hàng ›');
  const message=qiNode(open,'span','qi-mail-text');
  message.setAttribute('role','status');
  message.setAttribute('aria-atomic','true');
  qiNode(message,'b','',item);
  qiNode(message,'span','',detail);
  open.setAttribute('aria-label',title+'. '+item+'. '+detail+' Mở mục Đơn hàng.');
  const dismiss=qiButton(row,'×',()=>qiAcknowledge(book,[current]),'qi-mail-close');
  dismiss.setAttribute('aria-label','Đóng thông báo giao hàng');
  for(const name of ['pointerdown','click','keydown','keyup'])row.addEventListener(name,e=>e.stopPropagation());
  if(old)old.replaceWith(row);else card.append(row);
}
function qiDeliveryHistory(root,run,render){
  const rows=qiHistory(run),unread=qiUpdates(run);
  if(!rows.length&&!unread.length)return;
  const book=qiReadState(run);
  const line=qiNode(root,'div','qio-line qi-history-title');
  qiNode(line,'b','qi-subhead',rows.length?'Lịch sử giao hàng':'Thông báo giao hàng');
  if(unread.length)qiButton(line,'Đánh dấu tất cả là đã đọc',()=>{qiAcknowledge(book,unread);render()});
  for(const p of rows){
    const {kind,title,item,detail}=qiNoticeText(p);
    const group=qiNode(root,'div','qi-group qio-group qi-history qi-mail-'+kind);
    const head=qiNode(group,'div','qio-line');
    qiNode(head,'strong','',title);
    qiNode(head,'span','qi-meta',(book.ids.has(qiNoticeId(p))?'':'Mới · ')+'Năm '+Math.floor(p.at));
    qiNode(group,'b','',item);
    if(kind==='refund')qiNode(group,'div','',detail);
    qiNode(group,'span','qi-meta',p.from+' → '+qiPlaceVI(p.to));
  }
}
// Game time advances in years rounded to six decimals.
const qiArrived=(run,p)=>p.due<=run.nam+1e-6;
function qiSettle(ctx){
  const run=ctx.run,letters=qiPackets(run);
  if(!letters.length||!letters.some(p=>qiArrived(run,p)))return;
  const destinations=qiDestinations(ctx);
  // Remove each parcel in the same save transaction as delivery/refund.
  // A held parcel retains its original outcome and never rolls again.
  for(let i=0;i<letters.length;){
    const p=letters[i];
    if(!qiArrived(run,p)){i++;continue}
    const d=destinations.find(a=>a.key===p.destination);
    const label=herbName(p.itemId)+' ×'+p.qty;
    if(!p.found||!ctx.content.items.has(p.itemId)||!d){
      run.nhanVat.linhThach+=p.total;
      letters.splice(i,1);
      run.modData[ID].receipts=qiClosed(run,p,!d?'lost':!p.found?'unavailable':'missing');
      qiReceipt(ctx,label+' · '+(!d?'Không còn nơi nhận':'Không có hàng')+'. Đã hoàn '+p.total+' linh thạch.',p.slot);
    }else if(!d.room(p.itemId)){
      i++;
      if(!p.held){
        p.held=true;
        qiReceipt(ctx,label+' đang chờ chỗ trống tại '+d.name+'. Dọn trống một ô trong kho hoặc yêu cầu hoàn tiền ở mục Đơn hàng.',d.slot);
      }
    }else{
      d.put(p.itemId,p.qty);
      letters.splice(i,1);
      run.modData[ID].receipts=qiClosed(run,p,'delivered');
      qiReceipt(ctx,label+' đã đến '+d.name+'.',d.slot);
    }
  }
}
function qiSetupAvailable(){
  const L=tt.core.index;
  return typeof tt.game?.modAction==='function'&&typeof L.sectStorageCapacity==='function'&&
    typeof L.storageHasRoom==='function'&&typeof L.orderFound==='function'&&
    typeof tt.core['encounter/shop/orderActions']?.shopOrderOptions==='function';
}
async function qiSetDelivery(on){
  if(!on&&(qiStanding(tt.state().run).transit.length||qiStanding(tt.state().run).plans.some(p=>p.enabled)))return 'Hãy tạm dừng Hậu cần và xử lý hết đơn đang giao trước.';
  if(!on&&qiPackets(tt.state().run).length)return 'Hãy xử lý hết các đơn đang chờ trước.';
  if(on&&!qiSetupAvailable())return 'Phiên bản này chưa hỗ trợ giao hàng.';
  try{
    if(localStorage.getItem('tu-tien:mods.booting'))return 'Hãy chờ trò chơi khởi động xong rồi thử lại.';
    if(await tt.game.saveAllNow()!==true)return 'Chưa thể xác nhận đã lưu trò chơi. Hãy lưu rồi thử lại.';
    if(on)localStorage.setItem(qiDeliveryFlag,'1');else localStorage.removeItem(qiDeliveryFlag);
    window.location.reload();
  }catch{return 'Không lưu được thiết lập này. Chưa trừ linh thạch.'}
}
const qiPending=(run)=>qiPackets(run).map(p=>({key:p.key,name:herbName(p.itemId),qty:p.qty,total:p.total,
  shop:p.from,destination:qiPlaceVI(p.to),remaining:Math.max(0,p.due-run.nam),held:!!p.held}));
const qiUsed=run=>qiPackets(run).length+(run.orders?.length||0);
const qiBlock=run=>!run?.nhanVat||run.ketThuc?'Hãy mở bản lưu có nhân vật còn sống.':
  run.tran?'Hãy kết thúc trận đấu trước khi đặt hàng.':
  qiUsed(run)>=qiMaxOrders()?'Đã đủ số đơn tối đa, kể cả đơn nhận tại cửa hàng.':'';
function qiDuplicate(run,shop,id){
  return [ ...(run.orders||[]), ...qiPackets(run), ...qiStanding(run).transit].some(o=>o.slot===shop.slot&&o.encId===shop.encId&&o.itemId===id);
}
function qiAtCounter(ctx,q) {
  const {active,viTri}=ctx.run;
  return !!active&&viTri===q.slot&&active.id===q.encId&&active.slot===viTri&&
    ctx.content.encounters.get(active.id)?.kind==='cua_hang'&&tt.core.index.isShopEncounter(ctx.content,ctx.run);
}
function qiLocalOrder(ctx,q){
  if(!qiAtCounter(ctx,q))return;
  const L=tt.core.index;
  return L.withChoiceMemo(()=>L.shopOrderOptions(ctx)).find(o=>o.itemId===q.itemId);
}
function qiReject(message){return {ok:false,message}}
function qiPurchase(ctx,q,data){
  const {run}=ctx,L=tt.core.index;
  const reason=qiBlock(run);
  if(reason)return qiReject(reason);
  const stale=()=>qiReject('Báo giá đã thay đổi. Hãy kiểm tra lại đơn hàng.');
  if(!qiAtCounter(ctx,q))return qiReject('Hãy trở lại cửa hàng để thanh toán.');
  const d=qiDestinations(ctx).find(x=>x.key===q.destination);
  if(!d||q.now!==run.nam||!Number.isSafeInteger(q.qty)||q.qty<1||!Number.isSafeInteger(q.total)||q.total<=0||
     !Number.isFinite(q.wait)||q.wait<=0||run.nhanVat.linhThach<q.total)return stale();
  const old=data.data()||{},serial=(old.serial||0)+1;
  let itemId=q.itemId,qty=q.qty,found=true,from;
  if(q.stock){
    if(q.wait!==1/12||!Number.isInteger(q.offerIndex))return stale();
    const buy=qiBuyStock(ctx,q);
    if(buy.error)return qiReject(buy.error);
    itemId=buy.id;qty=buy.units;
    if(!ctx.content.items.has(itemId)||!Number.isSafeInteger(qty)||qty<=0)throw Error('Kết quả mua hàng không hợp lệ');
    from=ctx.content.encounters.get(q.encId).ten;
  }else{
    if(qiDuplicate(run,q,q.itemId))return stale();
    const o=qiLocalOrder(ctx,q);
    if(!o?.offered||o.price*q.qty!==q.total||o.maxQty<q.qty||o.wait!==q.wait)return stale();
    found=L.orderFound(ctx,ctx.content.items.get(itemId),q.encId,q.slot);
    from=ctx.content.encounters.get(q.encId).ten;
    run.nhanVat.linhThach-=q.total;
  }
  const parcel={key:String(serial),slot:q.slot,encId:q.encId,from,itemId,qty,total:q.total,found,
    destination:d.key,to:d.name,due:Math.round((run.nam+q.wait)*1e6)/1e6};
  data.setData({...old,serial,parcels:[...qiPackets(run),parcel]});
  const message='Đã trả '+q.total+' linh thạch để mua '+herbName(itemId)+' ×'+qty+' → '+d.name+' · '+duration(q.wait)+'.';
  qiReceipt(ctx,message,d.slot);
  return {ok:true,message};
}
function qiCancelHeld(ctx,key,data){
  const run=ctx.run,p=qiPackets(run).find(p=>p.key===key&&p.held);
  if(!p||!qiArrived(run,p))return qiReject('Đơn này không còn chờ chỗ trống.');
  data.setData({...data.data(),parcels:qiPackets(run).filter(x=>x.key!==key),receipts:qiClosed(run,p,'cancelled')});
  run.nhanVat.linhThach+=p.total;
  const message='Đã hoàn '+p.total+' linh thạch cho '+herbName(p.itemId)+' ×'+p.qty+'.';
  qiReceipt(ctx,message,p.slot);return {ok:true,message};
}
let qiResult;
function qiTransact(payload){
  if(!qiCourier)return qiReject('Hãy bật giao hàng trước.');
  const now=tt.state().run,prior=now?.modData?.[ID]?.serial;
  qiResult=undefined;
  safe('lệnh giao hàng',()=>tt.game.modAction(ID,'prepay',payload));
  const after=tt.state().run;
  const applied=payload.refund?!qiPackets(after).some(p=>p.key===payload.refund):
    (after?.modData?.[ID]?.serial??0)===(prior??0)+1;
  if(qiResult&&(!qiResult.ok||applied))return qiResult;
  return qiReject('Chưa thể xác nhận giao dịch. Hãy kiểm tra mục Đơn hàng và số linh thạch còn lại.');
}
const qiCheckout=q=>qiTransact(q),qiRefund=key=>qiTransact({refund:key});
function setupDelivery(handle){
  if(safe('thiết lập giao hàng',()=>localStorage.getItem(qiDeliveryFlag))!=='1')return;
  const hook='core/kernel/modHooks';
  if(!handle.patchable('core/').some(f=>f.path===hook&&f.names.includes('emitModEvent')))return;
  handle.addAction('prepay',(ctx,payload,data)=>{
    if(!live||!qiCourier||ctx.readOnly||!payload||ctx.run?.ketThuc)return 'khong_tick';
    qiResult=payload.refund?qiCancelHeld(ctx,payload.refund,data):qiPurchase(ctx,payload,data);
    return 'khong_tick';
  });
  handle.patch(hook,'emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    if(live&&event==='timePass'&&data?.years>0&&!ctx.readOnly&&!ctx.run?.ketThuc&&qiPackets(ctx.run).length)
      safe('nhận hàng',()=>qiSettle(ctx));
    return result;
  });
  qiCourier=true;
  handle.log?.('Đã bật giao hàng trả trước');
}
// Only show existing parcels here. Purchases and prepayment require a visit
// to an eligible shop. A held parcel can be refunded from this panel.
// Cave orders use a read-only view of the market. Never move the player,
// enter an encounter, advance a live RNG, or reuse the open shop's caches.
function qiVendorContext(ctx,slot,encId) {
  const L=tt.core.index,R=L.Rng,streams=new Map();
  const enc=encId?{id:encId,slot,taiNoi:true,vars:{},nodeFlags:{},transcript:[]}:undefined;
  const run={...ctx.run,viTri:slot,oNoi:slot,subPlace:undefined,active:enc,tran:undefined};
  return {content:ctx.content,world:ctx.world,meta:ctx.meta,run,noi:slot,enc,
    noticeLines:[],transcript:enc?.transcript,readOnly:true,injuryAtStart:ctx.injuryAtStart,
    readCache:new Map(),sharedCache:new Map(),rng:new R(run.rng),
    rngFor(key){
      if(!streams.has(key)){
        const seed=run.rngKeys?.[key];
        streams.set(key,typeof seed==='number'?new R(seed):R.fromSeed(run.seed+'|rng|'+key));
      }
      return streams.get(key);
    }};
}
function qiVendorPlace(ctx,slot) {
  const L=tt.core.index;
  if(!ctx.world.slotById.has(slot)||ctx.world.slot(slot).an)return false;
  const type=L.placeKind(ctx,ctx.run,slot);
  if(!type||!L.khopNoi(type,['thanh_tri','phuong_thi','sao_huyet','noi_con'])||
     L.conDong(ctx,ctx.run,slot)>0)return false;
  if(ctx.world.haven(slot)&&!L.havenKnownTo(ctx,slot))return false;
  if(L.khopNoi(type,['sao_huyet','noi_con'])&&!L.tribeAccess(ctx,slot)?.open)return false;
  return true;
}
function qiVendorMarket(def){
  return def?.kind==='cua_hang'&&def.tien_ich&&def.thu_mua!==false&&
    (!def.thu_mua?.kieu||['cho_lon','chuyen'].includes(def.thu_mua.kieu));
}
function qiVendorOpen(shadow,def,slot) {
  const L=tt.core.index;
  return L.isShopEncounter(shadow.content,shadow.run)&&L.keeperStanding(shadow,def,slot)?.st?.standing!=='sworn';
}
function qiVendorLabel(ctx,slot,def){
  const seen=ctx.run.viTri===slot||ctx.run.daKhamPha?.includes(slot)||ctx.run.havenKnown?.includes(slot);
  return {slot,encId:def.id,shop:def.ten,place:seen?ctx.world.info(slot).ten:''};
}
// Only static specialties survive a pass. Always query current eligibility,
// supply, wait and price; never cache a character's actual quotes.
const qiVendorRules=new WeakMap();
function qiVendorOffers(ctx,ids) {
  const L=tt.core.index,A=tt.core['encounter/shop/orderActions'],O=tt.core['encounter/shop/order'];
  const items=[...new Set(ids)].map(id=>ctx.content.items.get(id)).filter(Boolean);
  const result=new Map(items.map(item=>[item.id,[]]));
  if(!items.length||ctx.run.tran||ctx.run.ketThuc)return result;
  const markets=[...ctx.content.encounters.values()].filter(qiVendorMarket);
  const places=[...ctx.world.slotById.keys()];
  if(!places.length)return result;
  const eligible=new Map();
  // Spread searches across the map. Native maxQty depends only on the
  // item, so once we have several quotes for it no shop can offer more.
  const start=Math.floor(ctx.run.nam*12+1e-5)%places.length;
  // Map slots are geographically clustered. Use a prime stride to sample
  // different regions, falling back to unit steps for a multiple of 149.
  const stride=places.length%149?149:1;
  for(let i=0;i<places.length;i++){
    const slot=places[(start+i*stride)%places.length];
    if(!qiVendorPlace(ctx,slot))continue;
    const tier=L.placeTier(ctx,slot),evil=!!ctx.world.info(slot).phe,key=tier+'|'+evil;
    if(!eligible.has(key))eligible.set(key,items.filter(item=>O.orderableAt(item,tier,evil)));
    const wanted=eligible.get(key).filter(item=>result.get(item.id).length<6);
    if(!wanted.length)continue;
    const loc=qiVendorContext(ctx,slot);
    for(const def of markets){
      let rule=qiVendorRules.get(def);
      if(rule&&(!rule.allowed||rule.kinds&&!wanted.some(item=>rule.kinds.includes(item.loai))))continue;
      if(!L.eligible(loc,def,slot)||!L.chotDuocBien(loc,def,slot))continue;
      const shadow=qiVendorContext(ctx,slot,def.id);
      if(!qiVendorOpen(shadow,def,slot))continue;
      if(!rule){
        rule=L.withChoiceMemo(()=>A.orderRule(shadow));
        if(!def.choices?.some(c=>c.nguon))qiVendorRules.set(def,rule);
      }
      if(!rule.allowed)continue;
      for(const item of wanted){
        const list=result.get(item.id);
        if(list.length>=6||rule.kinds&&!rule.kinds.includes(item.loai)||!L.orderOffered(shadow,item,def.id,slot))continue;
        list.push({...qiVendorLabel(ctx,slot,def),itemId:item.id,offered:true,
          price:A.orderPrice(shadow,item.id),maxQty:L.orderMaxQty(item),wait:L.orderWait(shadow,item,slot)});
      }
      if(wanted.every(item=>result.get(item.id).length>=6))break;
    }
    if(items.every(item=>result.get(item.id).length>=6))break;
  }
  for(const list of result.values())list.sort((a,b)=>a.price-b.price||a.wait-b.wait||b.maxQty-a.maxQty);
  return result;
}
// Checkout uses the complete game activity list and order options. This
// also respects rotating utilities, modded locks, and changed specialties.
function qiVendorQuote(ctx,q){
  const L=tt.core.index,def=ctx.content.encounters.get(q.encId);
  if(ctx.run.tran||ctx.run.ketThuc||!qiVendorMarket(def)||!qiVendorPlace(ctx,q.slot))return;
  const loc=qiVendorContext(ctx,q.slot);
  if(!L.placeActivities(loc,q.slot).some(a=>a.id===q.encId&&!a.lockedReason))return;
  const shadow=qiVendorContext(ctx,q.slot,q.encId);
  if(!qiVendorOpen(shadow,def,q.slot))return;
  const o=L.withChoiceMemo(()=>L.shopOrderOptions(shadow)).find(x=>x.itemId===q.itemId);
  if(o?.offered)return {...qiVendorLabel(ctx,q.slot,def),...o};
}
// Call exactly once for an accepted purchase, never to rank offers.
function qiVendorFound(ctx,q){
  return tt.core.index.orderFound(qiVendorContext(ctx,q.slot,q.encId),ctx.content.items.get(q.itemId),q.encId,q.slot);
}

// Standing orders are save-local. A clan parcel reserves credit, never cash.
// Only successful delivery moves money out of the same clan's treasury.
const qiPerMember=1000;
const qiStandingLimit=100;
const qiStandingInt=(x,max=1000000000)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const qiStandingMaterial=id=>typeof id==='string'&&qiMaterials.has(tt.content.items.get(id)?.loai);
const qiMonth=run=>Math.floor(run.nam*12+1e-6);
const qiMoney=n=>Math.floor(n).toLocaleString('vi-VN');
function qiStanding(run){
  const old=run?.modData?.[ID]?.standing;
  if(old?.schema===2){
    // Never bill a personal plan in the background or change its payer
    // without a new action. Retain prior parcels for delivery and refunds.
    if(!old.plans.some(x=>x.payer!=='clan'&&x.enabled))return old;
    return {...old,plans:old.plans.map(x=>x.payer==='clan'?x:{...x,enabled:false})};
  }
  // Preview 1 only bought at the counter. Require fresh consent for automation.
  const s={schema:2,plans:[],transit:[],debts:[],serial:0,history:[],
    reserve:qiStandingInt(old?.reserve)?old.reserve:1000,budget:qiStandingInt(old?.budget)?old.budget:0,
    spent:qiStandingInt(old?.spent)?old.spent:0,year:old?.year??0};
  if(old?.targets?.length||old?.destination)s.plans.push({destination:old.destination||'',payer:'personal',
    enabled:false,pouch:true,targets:old.targets||[],legacy:true});
  return s;
}
function qiLogisticsDestinations(ctx){
  const all=qiDestinations(ctx),L=tt.core.index;
  for(const c of qiAllCaves(ctx)){
    const {dp,slot}=c;let d=all.find(x=>x.stock===dp.kho);
    if(!d){
      d={key:qiReserveKey(ctx.run,dp,slot),slot,name:'Kho đồ · '+c.name,stock:dp.kho,
        room:id=>L.khoConCho(dp,id),put(id,n){dp.kho[id]=(dp.kho[id]||0)+n}};
      all.push(d);
    }
    d.cave=true;d.capacity=L.khoSucChua(dp);
  }
  for(const d of all)if(!d.cave)d.capacity=L.sectStorageCapacity(ctx.run.tongMon.capBac);
  return all;
}
function qiClanLine(ctx,s){
  const own=qiTreasuryHead(ctx,'clan'),list=tt.core['encounter/awe_tribute']?.liveMembers;
  if(!own||typeof list!=='function'||!Number.isFinite(own.st.treasury))return;
  const {key,st}=own,members=list(ctx,key).length,limit=qiPerMember*members;
  const owed=s.debts.find(x=>x.key===key)?.amount||0;
  const reserved=s.transit.reduce((a,p)=>a+(p.clan===key?p.total:0),0);
  const cash=Math.max(0,Math.floor(st.treasury));
  const free=Math.max(0,limit-owed-reserved);
  return {key,st,members,limit,cash,reserved,owed,free,available:Math.max(0,Math.min(free,cash-reserved))};
}
function qiShortage(ctx,s,plan,d,row){
  const {run}=ctx,id=row.id,store=d.stock[id]||0,pouch=plan.pouch?(run.nhanVat.tuiDo?.[id]||0):0;
  let pending=0,other=0;
  const projected={...d.stock};
  for(const p of [...qiPackets(run),...s.transit]){
    if(p.destination===d.key){
      projected[p.itemId]=(projected[p.itemId]||0)+p.qty;
      if(p.itemId===id)pending+=p.qty;
    }else if(p.itemId===id&&plan.pouch)other+=p.qty;
  }
  const pickup=(run.orders||[]).filter(x=>x.itemId===id).reduce((a,x)=>a+(x.qty??1),0);
  const need=Math.max(0,row.qty-store-pouch-pending-(plan.pouch?pickup+other:0));
  let reason='';
  if(!need)reason=pending?'Đang giao':'Đã đủ';
  else if(pending||plan.pouch&&pickup||other)reason='Đang chờ đơn đã đặt';
  else if(!d.room(id)||!tt.core.index.storageHasRoom(projected,d.capacity,id))reason='Nơi nhận đã hết ô trống';
  return {store,pouch,pending,pickup,other,need,reason};
}
function qiStandingLog(ctx,s,msg,slot){
  s.history.unshift({at:ctx.run.nam,msg});
  s.history.length=Math.min(s.history.length,16);
  safe('nhật ký hậu cần',()=>qiReceipt(ctx,msg,slot));
}
function qiCloseFreight(ctx,s,p,why){
  const n=s.transit.indexOf(p);
  if(n<0)return;
  s.transit.splice(n,1);
  if(!p.clan)ctx.run.nhanVat.linhThach+=p.total;
  qiStandingLog(ctx,s,herbName(p.itemId)+' ×'+p.qty+' · '+why+' · '+qiMoney(p.total)+(p.clan?' linh thạch đã được hoàn lại vào hạn mức.':' linh thạch đã được hoàn trả.'),p.slot);
}
function qiSettleFreight(ctx,s,dests,account){
  for(const p of s.transit.slice()){
    if(!qiArrived(ctx.run,p))continue;
    const d=dests.find(x=>x.key===p.destination);
    if(!p.found||!ctx.content.items.has(p.itemId)||!d||(p.clan&&account?.key!==p.clan)){
      qiCloseFreight(ctx,s,p,!d?'Nơi nhận không còn':p.clan&&account?.key!==p.clan?'Đã mất quyền sử dụng tín dụng gia tộc':'Thương nhân không tìm được hàng');
      continue;
    }
    const money=p.clan&&account.st.treasury<p.total;
    if(!d.room(p.itemId)||money){
      const reason=money?'Ngân khố không đủ':'Kho đã đầy';
      if(p.held!==reason)qiStandingLog(ctx,s,herbName(p.itemId)+' bị giữ lại · '+reason+' tại '+d.name+'.',d.slot);
      p.held=reason;
      continue;
    }
    if(!Number.isSafeInteger((d.stock[p.itemId]||0)+p.qty))continue;
    d.put(p.itemId,p.qty);
    if(p.clan){
      account.st.treasury-=p.total;
      let debt=s.debts.find(x=>x.key===p.clan);
      if(!debt){debt={key:p.clan,amount:0};s.debts.push(debt)}
      debt.amount+=p.total;
    }
    s.transit.splice(s.transit.indexOf(p),1);
    qiStandingLog(ctx,s,herbName(p.itemId)+' ×'+p.qty+' đã đến '+d.name+' · '+(p.clan?'gia tộc đã trả ':'đã trả trước ')+qiMoney(p.total)+'.',d.slot);
  }
}
function qiSourceFreight(ctx,s,dests,plans){
  const {run}=ctx,line=qiClanLine(ctx,s),jobs=[];
  let orders=0,cost=0,first='';
  function skip(row,reason){
    row.note=reason;
    if(!first)first=herbName(row.id)+' · '+reason;
  }
  for(const plan of plans){
    const d=dests.find(x=>x.key===plan.destination);
    if(!d){plan.enabled=false;first||='Không thể giao đến nơi này.';continue}
    if(plan.payer!=='clan'||!line||line.key!==plan.clan){plan.enabled=false;first||='Không thể dùng tín dụng gia tộc.';continue}
    for(const row of plan.targets){
      delete row.note;
      if(!qiStandingMaterial(row.id)){skip(row,'Không có nguyên liệu');continue}
      const check=qiShortage(ctx,s,plan,d,row);
      if(!check.need)continue;
      if(check.reason){skip(row,check.reason);continue}
      if(!line.available){skip(row,'Đã hết hạn mức hoặc cạn ngân khố');continue}
      jobs.push({plan,d,row});
    }
  }
  if(jobs.length){
    const quotes=qiVendorOffers(ctx,[...new Set(jobs.map(j=>j.row.id))]);
    // The engine limits each mod's data to 256 KiB. Keep room for its
    // other records and for the receipt written when a parcel settles.
    const encoded=x=>{const t=JSON.stringify(x);return typeof TextEncoder==='function'?new TextEncoder().encode(t).length:t.length*3};
    let bytes=encoded({...run.modData?.[ID],standing:s});
    for(const {plan,d,row} of jobs){
      // Reserve slots, gold and credit incrementally across all locations.
      const check=qiShortage(ctx,s,plan,d,row);
      if(!check.need)continue;
      if(check.reason){skip(row,check.reason);continue}
      const funds=line;
      const offers=quotes.get(row.id)||[];
      let left=check.need;
      // A large request may be split among independent vendors. An existing
      // contract for this material at a counter already uses its allocation.
      const full=o=>o.maxQty>=check.need&&o.price*check.need<=funds.available;
      for(const o of [...offers.filter(full),...offers.filter(o=>!full(o))]){
        if(!left||!funds.available)break;
        if(o.price>funds.available)continue;
        if(s.transit.some(p=>p.itemId===row.id&&p.slot===o.slot&&p.encId===o.encId))continue;
        if(bytes>=228*1024){skip(row,'Đang chờ chỗ trống trong bản lưu');break}
        const q=safe('đặt hàng với thương nhân',()=>qiVendorQuote(ctx,o));
        if(!q?.offered||q.itemId!==row.id||q.price!==o.price||!qiStandingInt(q.price)||!q.price||
           !qiStandingInt(q.maxQty)||!q.maxQty||!(q.wait>0&&Number.isFinite(q.wait)))continue;
        const qty=Math.min(left,q.maxQty,Math.floor(funds.available/q.price));
        if(!qty)continue;
        const total=q.price*qty;
        const found=safe('thương nhân tìm hàng',()=>qiVendorFound(ctx,q));
        if(typeof found!=='boolean')continue;
        const order={key:++s.serial,encId:q.encId,itemId:row.id,qty,total,clan:line.key,destination:d.key,
          slot:q.slot,from:[o.shop,o.place].filter(Boolean).join(' · ')||q.slot,
          due:Math.round((run.nam+q.wait)*1e6)/1e6,found};
        bytes+=encoded(order)+1;
        s.transit.push(order);
        funds.available-=total;
        orders++;cost+=total;left-=qty;
        qiStandingLog(ctx,s,order.from+' · '+herbName(row.id)+' ×'+qty+' → '+d.name+' · '+qiMoney(total)+' linh thạch đã được tạm giữ trong hạn mức.',d.slot);
      }
      if(left===check.need&&!row.note)skip(row,!offers.length?'Không có thương nhân phù hợp':offers.every(o=>o.price>funds.available)?
        'Hạn mức hoặc ngân khố không đủ':'Chưa có báo giá');
    }
  }
  return orders?'Đã đặt '+orders+' đơn' + ' với tổng giá '+qiMoney(cost)+' linh thạch.':first||'Đã đủ mọi mục tiêu.';
}
// Only parcels addressed to the same administrative store follow a move.
// Personal caves, shop origins and historical receipts keep their identities.
function qiMoveFreight(ctx,event,data){
  const run=ctx.run,st=run.admin?.[data?.key],tm=run.tongMon;
  if(!data?.from||!data.to||data.from===data.to)return;
  const sect=event==='sectMoved';
  if(sect?(!tm||tm.slot!==data.to||!Number.isFinite(tm.namVao)):
    (st?.kind!=='clan'||st.seatSlot!==data.to||!Number.isFinite(st.seatCave?.namLap)))return;
  const id=slot=>JSON.stringify(sect?['sect',slot,tm.namVao]:['manor',slot,st.seatCave.namLap]);
  const before=id(data.from),after=id(data.to),s=run.modData?.[ID]?.standing;
  for(const p of [...qiPackets(run),...(s?.plans||[]),...(s?.transit||[]),s]){
    if(p?.destination!==before)continue;
    p.destination=after;
    if(p.to)p.to=(sect?'Tĩnh thất tông môn · ':'Kho phủ đệ · ')+qiDestLabel(ctx,data.to);
  }
}
function qiFreightTick(ctx){
  const run=ctx.run,s=run.modData?.[ID]?.standing;
  if(!qiCourier||s?.schema!==2||!run.nhanVat||run.tran)return;
  for(const p of s.plans)if(p.payer!=='clan'&&p.enabled)p.enabled=false;
  const month=qiMonth(run);
  const plans=s.plans.filter(p=>p.enabled&&p.targets.length&&p.checked!==month);
  const due=s.transit.some(p=>qiArrived(run,p));
  if(!due&&!plans.length)return;
  const dests=qiLogisticsDestinations(ctx);
  if(due)qiSettleFreight(ctx,s,dests,qiClanLine(ctx,s));
  if(plans.length){
    for(const p of plans)p.checked=month;
    qiSourceFreight(ctx,s,dests,plans);
  }
}
function qiNewPlan(d,line){
  return {destination:d.key,targets:[],payer:'clan',clan:line?.key||null,enabled:false,pouch:false};
}
function qiStandingUpdate(ctx,p,data){
  const {run}=ctx;
  if(!p||typeof p!=='object'||run.tran||!run.nhanVat)return qiReject('Hãy kết thúc trận đấu trước khi chỉnh Hậu cần.');
  const s=JSON.parse(JSON.stringify(qiStanding(run))),dests=qiLogisticsDestinations(ctx),line=qiClanLine(ctx,s);
  const d=dests.find(x=>x.key===p.destination);
  let plan=s.plans.find(x=>x.destination===p.destination);
  let message='Đã lưu thiết lập.';
  if(p.kind==='repay'){
    if(!line||line.key!==p.clan||!line.owed||!dests.some(x=>x.cave&&x.slot===run.viTri))
      return qiReject('Hãy về động phủ hoặc phủ đệ để trả nợ gia tộc.');
    const n=p.amount;
    if(!qiStandingInt(n)||!n||n>line.owed||run.nhanVat.linhThach<n)return qiReject('Hãy kiểm tra số dư và khoản nợ còn lại.');
    line.st.treasury+=n;
    run.nhanVat.linhThach-=n;
    s.debts.find(x=>x.key===line.key).amount-=n;
    message='Đã trả '+qiMoney(n)+' linh thạch cho gia tộc.';
    qiStandingLog(ctx,s,message,run.viTri);
  }else if(p.kind==='cancel'){
    const parcel=s.transit.find(x=>x.key===p.key&&x.held&&qiArrived(run,x));
    if(!parcel)return qiReject('Đơn giao này không còn bị giữ lại.');
    qiCloseFreight(ctx,s,parcel,'Đã hủy');message=s.history[0].msg;
  }else if(p.kind==='pause'){
    if(!plan)return qiReject('Kho này chưa có kế hoạch.');
    plan.enabled=false;message='Đã tạm dừng đặt hàng định kỳ. Các đơn đã đặt vẫn sẽ được giao.';
  }else{
    if(!d)return qiReject('Hãy chọn một kho khả dụng.');
    if(!plan){plan=qiNewPlan(d,line);s.plans.push(plan)}
    if(p.kind==='settings'){
      if(p.payer!=='clan'||!line||line.key!==p.clan)return qiReject('Không thể dùng tín dụng gia tộc.');
      if(typeof p.enabled!=='boolean'||typeof p.pouch!=='boolean')return qiReject('Hãy kiểm tra thiết lập.');
      if(p.enabled&&!qiCourier)return qiReject('Hãy bật giao hàng trước.');
      Object.assign(plan,{payer:'clan',clan:line.key,enabled:p.enabled,pouch:p.pouch,legacy:false,checked:qiMonth(run)});
      for(const row of plan.targets)delete row.note;
      message=p.enabled?'Đã bật đặt hàng hằng tháng.':'Đã tắt đặt hàng hằng tháng.';
    }else if(p.kind==='pouch'){
      if(typeof p.pouch!=='boolean')return qiReject('Hãy kiểm tra nguồn hàng đã chọn.');
      plan.pouch=p.pouch;
      for(const row of plan.targets)delete row.note;
    }else if(p.kind==='priority'){
      // Reorder only. Never replace quantities or drop hidden rows.
      const ids=p.ids,byId=new Map(plan.targets.map(r=>[r.id,r]));
      if(!Array.isArray(ids)||ids.length!==plan.targets.length||new Set(ids).size!==ids.length||
         ids.some(id=>!byId.has(id)))return qiReject('Mục tiêu đã thay đổi. Hãy mở lại Hậu cần.');
      plan.targets=ids.map(id=>byId.get(id));
      message='Đã lưu thứ tự ưu tiên.';
    }else if(p.kind==='targets'){
      if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>qiStandingLimit||p.rows.some(r=>!r||!qiStandingInt(r.qty,99999)||!qiStandingMaterial(r.id)&&r.qty))return qiReject('Hãy kiểm tra nguyên liệu và số lượng (từ 1 đến 99.999).');
      const map=new Map(plan.targets.map(r=>[r.id,r.qty]));
      for(const r of p.rows){
        if(!r.qty)map.delete(r.id);
        else map.set(r.id,p.merge?Math.max(map.get(r.id)||0,r.qty):r.qty);
      }
      if(map.size>qiStandingLimit)return qiReject('Mỗi kho được chọn tối đa 100 loại nguyên liệu.');
      const oldRows=new Map(plan.targets.map(row=>[row.id,row]));
      plan.targets=[...map].map(([id,qty])=>oldRows.get(id)?.qty===qty?oldRows.get(id):{id,qty});
      if(!plan.targets.length)plan.enabled=false;
      message=p.merge?'Đã gộp nguyên liệu đang theo dõi.':'Đã lưu mục tiêu.';
    }else if(p.kind==='recover'){
      const old=s.plans.find(x=>x.destination===p.old);
      if(!old||dests.some(x=>x.key===p.old)||plan.targets.length)return qiReject('Trước tiên hãy chọn kho chưa đặt mục tiêu.');
      plan.targets=old.targets;plan.enabled=false;plan.pouch=old.pouch;
      s.plans=s.plans.filter(x=>x!==old);message='Đã chuyển mục tiêu. Đặt hàng hằng tháng đang tắt.';
    }else if(p.kind==='run'){
      if(!qiCourier||!plan.targets.length)return qiReject('Hãy bật giao hàng và thêm nguyên liệu trước.');
      if(p.payer!=='clan'||!line||line.key!==p.clan)return qiReject('Không thể dùng tín dụng gia tộc.');
      // Explicit one-time order. A previously paused plan stays paused.
      if(plan.payer!=='clan'||plan.clan!==line.key)plan.enabled=false;
      Object.assign(plan,{payer:'clan',clan:line.key,legacy:false});
      plan.checked=qiMonth(run);
      message=qiSourceFreight(ctx,s,dests,[plan]);
    }else return qiReject('Thao tác Hậu cần không hợp lệ.');
  }
  data.setData({...data.data(),standing:s});
  return {ok:true,message};
}
let qiStandingResult;
function qiStandingAction(payload){
  qiStandingResult=undefined;
  safe('thao tác hậu cần',()=>tt.game.modAction(ID,'stock_targets',payload));
  return qiStandingResult||qiReject('Không thể thực hiện. Hãy kiểm tra số dư.');
}
function setupStanding(handle){
  if(typeof handle.addAction!=='function')return;
  handle.addAction('stock_targets',(ctx,payload,data)=>{
    if(live&&!ctx.readOnly&&ctx.run&&!ctx.run.ketThuc)qiStandingResult=qiStandingUpdate(ctx,payload,data);
    return 'khong_tick';
  });
  if(!qiCourier)return;
  handle.patch('core/kernel/modHooks','emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    if(live&&!ctx.readOnly&&ctx.run&&!ctx.run.ketThuc){
      if(event==='timePass'&&data?.years>0)safe('cập nhật hậu cần',()=>qiFreightTick(ctx));
      if(event==='sectMoved'||event==='manorMoved')safe('di dời kho hậu cần',()=>qiMoveFreight(ctx,event,data));
    }
    return result;
  });
}
function qiStandingRecipeTargets(run,book){
  const map=new Map();let skipped=0;
  for(const [id,e] of book.entries){
    const recipe=qiFormula(id);if(!recipe)continue;
    for(const r of qiRecipeNeeds(run,recipe,e.batches,e.picks,e.only)){
      if(e.only&&!e.only.includes(r.key))continue;
      if(!r.id||!qiStandingMaterial(r.id)){skipped++;continue}
      map.set(r.id,Math.min(99999,(map.get(r.id)||0)+r.need));
    }
  }
  return {rows:[...map].map(([id,qty])=>({id,qty})),skipped};
}

// Share the game's Kind dropdown typography, surface, arrow and selection
// treatment. Native <select> would hand the open list to the Android theme.
let qiPickerSerial=0;
function qiFreightArrow(host,up=false){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','1em');svg.setAttribute('height','1em');
  svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',up?'M3 10.5 8 5.5 13 10.5':'M3 5.5 8 10.5 13 5.5');
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
  path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');
  path.setAttribute('stroke-linejoin','round');svg.append(path);host.append(svg);
}
function qiFreightSelect(host,label,options,value,change,cls=''){
  const id='qi-freight-options-'+(++qiPickerSerial);
  const button=qiButton(host,'',open,'ui-select ui-field-sm qi-freight-pick '+cls);
  button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-label',label);
  button.setAttribute('aria-expanded','false');
  const caption=qiNode(button,'span','ui-select-label',options.find(x=>x[0]===value)?.[1]||'');
  qiFreightArrow(qiNode(button,'span','ui-select-arrow'));
  button.disabled=!options.length;
  let close;
  function open(){
    if(close){close();return}
    const native=typeof HTMLElement.prototype.showPopover==='function';
    const popup=qiNode(host,native?'div':'dialog','ui-popup qi-freight-popup');
    if(native)popup.setAttribute('popover','auto');
    const menu=qiNode(popup,'div','ui-option-list has-selection');
    menu.id=id;menu.tabIndex=0;menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);
    let current=Math.max(0,options.findIndex(e=>e[0]===value)),prefix='',last=0;
    const rows=options.map(([key,name],i)=>{
      const el=qiNode(menu,'div','ui-option'+(key===value?' selected':''),name);
      el.id=id+'-'+i;el.setAttribute('aria-selected',String(key===value));el.setAttribute('role','option');
      el.onclick=e=>{e.stopPropagation();choose(i)};
      el.onpointermove=e=>{if(e.pointerType==='mouse')mark(i,false)};
      return el;
    });
    function mark(i,scroll=true){
      rows[current].classList.remove('active');current=Math.max(0,Math.min(rows.length-1,i));
      const el=rows[current];el.classList.add('active');menu.setAttribute('aria-activedescendant',el.id);
      if(scroll){
        const top=el.offsetTop,bot=top+el.offsetHeight;
        if(top<popup.scrollTop)popup.scrollTop=top;
        if(bot>popup.scrollTop+popup.clientHeight)popup.scrollTop=bot-popup.clientHeight;
      }
    }
    function choose(i){
      const [next,name]=options[i];close();
      caption.textContent=name;value=next;change(next);
    }
    function place(){
      if(!popup.isConnected)return;
      const v=window.visualViewport,r=button.getBoundingClientRect(),x=v?.offsetLeft||0,y=v?.offsetTop||0;
      const w=v?.width||innerWidth,h=v?.height||innerHeight;
      const width=Math.min(w-12,Math.max(r.width,Math.min(172,Math.max(140,...options.map(o=>o[1].length*8+38)))));
      const below=h+y-r.bottom-8,above=r.top-y-8;
      const up=below<Math.min(248,options.length*32+12)&&above>below;
      const space=Math.max(86,Math.min(320,up?above:below,h-16));
      Object.assign(popup.style,{width:width+'px',maxHeight:space+'px',
        left:Math.max(x+6,Math.min(r.left,x+w-width-6))+'px'});
      const top=up?r.top-3-popup.offsetHeight:r.bottom+3;
      popup.style.top=Math.max(y+4,Math.min(top,y+h-popup.offsetHeight-4))+'px';
    }
    const v=window.visualViewport;
    function cleanup(){
      if(!close)return;
      close=null;button.setAttribute('aria-expanded','false');button.removeAttribute('aria-controls');
      v?.removeEventListener('resize',place);window.removeEventListener('resize',place);
      observer.disconnect();popup.remove();
    }
    const observer=new MutationObserver(()=>{if(!popup.isConnected)cleanup()});
    close=()=>{
      if(native&&popup.matches(':popover-open'))popup.hidePopover();
      else if(!native&&popup.open)popup.close();
      cleanup();if(button.isConnected)button.focus({preventScroll:true});
    };
    popup.addEventListener('toggle',e=>{if(e.newState==='closed')cleanup()});
    popup.addEventListener('close',cleanup);
    popup.addEventListener('click',e=>{if(e.target===popup&&!native)close()});
    popup.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Tab'||e.key==='Escape'){if(e.key==='Escape')e.preventDefault();close();return}
      if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(current);return}
      const jump={ArrowUp:current-1,ArrowDown:current+1,Home:0,End:rows.length-1,PageUp:current-8,PageDown:current+8};
      if(Object.hasOwn(jump,e.key)){e.preventDefault();mark(jump[e.key]);return}
      if(e.key.length===1&&!e.ctrlKey&&!e.metaKey){
        const now=Date.now();prefix=(now-last>800?'':prefix)+qiNorm(e.key);last=now;
        const ix=options.findIndex(o=>qiNorm(o[1]).startsWith(prefix));
        if(ix>=0)mark(ix);
      }
    });
    if(native)popup.showPopover();else popup.showModal();
    button.setAttribute('aria-controls',id);button.setAttribute('aria-expanded','true');
    observer.observe(document.body,{childList:true,subtree:true});
    v?.addEventListener('resize',place);window.addEventListener('resize',place);
    place();menu.focus({preventScroll:true});mark(current);
  }
  button.onkeydown=e=>{if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!close){e.preventDefault();open()}};
  return button;
}

// The Storehouse tab uses the native scroll area. Tracker shares the same
// contents and uses its own scroll area. Both use the same saved targets.
function qiMountLogistics(host,slot){
  const state={slot},panel=qiNode(host,'section','qi-targets qi-freight-panel');
  const render=()=>{
    const book=targets(tt.state().run);
    panel.replaceChildren();
    if(!book){panel.textContent='Hãy tải một nhân vật còn sống trước.';return}
    qiStandingForm(panel,book,state,render);
  };
  for(const event of ['keydown','keyup'])panel.addEventListener(event,e=>{if(e.key!=='Escape')e.stopPropagation()});
  render();
  return ()=>panel.remove();
}
function qiStandingForm(parent,book,state,render){
  const run=tt.state().run,s=qiStanding(run);
  const root=qiNode(parent,'section','qi-delivery qi-freight');
  const scroll=parent.closest('.ui-trade-custom')||parent;
  const note=(host,txt,cls='qi-meta')=>qiNode(host,'div',cls,txt);
  const primary=(host,txt,fn)=>qiButton(host,txt,fn,'qi-btn qio-primary');
  const status=state.freightMessage;delete state.freightMessage;
  const page=state.freightPage||'Targets';
  const view=read(ctx=>{
    const ds=qiLogisticsDestinations(ctx),credit=qiClanLine(ctx,s);
    const d=ds.find(x=>x.key===state.freightKey)||ds.find(x=>x.cave&&x.slot===state.slot)||
      ds.find(x=>x.key===s.plans[0]?.destination)||ds.find(x=>x.cave&&x.slot===run.viTri)||ds[0];
    const plan=d&&(s.plans.find(x=>x.destination===d.key)||qiNewPlan(d,credit));
    const rows=plan?.targets.map(row=>{
      const check=qiShortage(ctx,s,plan,d,row),now=check.store+check.pouch;
      const expected=now+check.pending+(plan.pouch?check.pickup+check.other:0);
      return {id:row.id,now,target:row.qty,expected,check,note:row.note};
    });
    return {ds,d,credit,plan,rows};
  });
  if(!view){note(root,'Không thể dùng Hậu cần.');return}
  const {ds,d,credit,plan,rows}=view;
  const active=!!(plan?.enabled&&plan.payer==='clan'&&credit&&plan.clan===credit.key);
  const refresh=(top=false)=>{
    const pos=top?0:scroll.scrollTop;
    render();scroll.scrollTop=pos;
  };
  function change(which){state.freightPage=which;refresh(true)}
  const act=(payload,announce=false)=>{
    const r=qiStandingAction({destination:d?.key,...payload});
    if(!r.ok||announce)state.freightMessage=r;
    refresh(!r.ok||announce);return r.ok;
  };
  const tabs=qiNode(root,'div','qi-modes qi-freight-tabs');
  for(const name of ['Targets','Payment','Deliveries']){
    const b=qiButton(tabs,{Targets:'Mục tiêu',Payment:'Thanh toán',Deliveries:'Giao hàng'}[name]+(name==='Deliveries'&&s.transit.length?' ('+s.transit.length+')':''),()=>change(name));
    b.setAttribute('aria-pressed',String(name===page));
  }
  if(status)note(root,status.message,'qio-status '+(status.ok?'qi-ok':'qi-short')).setAttribute('role','status');
  if(page==='Payment'){
    // Membership sets the line. An order moves from reserved to owed on
    // delivery, so it counts exactly once before and after the handover.
    const used=credit?credit.reserved+credit.owed:0;
    const ledger=qiNode(root,'table','qi-ledger');
    ledger.setAttribute('aria-label','Tín dụng gia tộc tính bằng linh thạch');
    const header=qiNode(qiNode(ledger,'thead'),'tr');
    for(const text of ['Tài khoản gia tộc','Linh thạch'])qiNode(header,'th','',text).scope='col';
    const body=qiNode(ledger,'tbody');
    function entry(kind,name,value){
      const row=qiNode(body,'tr','qi-line-'+kind);
      const title=qiNode(row,'th','',name);title.scope='row';
      qiNode(row,'td','',credit?qiMoney(value):'—');
      return title;
    }
    const basis=entry('limit','Hạn mức',credit?.limit);
    if(credit)qiNode(basis,'small','',credit.members+' '+(credit.members===1?'thành viên':'thành viên')+' × '+qiMoney(qiPerMember));
    entry('used','Đã sử dụng',used);
    if(credit){
      entry('reserved','Tạm giữ cho đơn hàng',credit.reserved);
      entry('owed','Nợ gia tộc',credit.owed);
    }
    entry('available','Còn khả dụng',credit?.free);
    if(!credit){note(root,'Phải là gia chủ mới dùng được tín dụng gia tộc.');return}
    if(used>credit.limit)note(root,'Đã vượt hạn mức hiện tại '+qiMoney(used-credit.limit)+' linh thạch.','qi-short');
    // Available credit and spendable treasury funds can differ.
    if(credit.available<credit.free)note(root,'Ngân khố còn đủ trả '+qiMoney(credit.available)+' linh thạch cho đơn mới.','qi-meta');
    const home=ds.some(x=>x.cave&&x.slot===run.viTri);
    const amount=Math.max(0,Math.min(credit.owed,Math.floor(run.nhanVat.linhThach)));
    const pay=qiNode(root,'div','qi-credit-pay');
    const partial=amount>0&&amount<credit.owed;
    const label=partial?'Trả '+qiMoney(amount)+' từ túi đồ':'Trả nợ gia tộc';
    primary(pay,label,()=>act({kind:'repay',clan:credit.key,amount},true)).disabled=!amount||!home;
    if(credit.owed&&!home)note(pay,'Hãy về động phủ hoặc phủ đệ để trả nợ.');
    else if(credit.owed&&!amount)note(pay,'Túi đồ không có linh thạch.');
    else if(partial)note(pay,qiMoney(credit.owed-amount)+' linh thạch vẫn còn phải trả.');
    else if(!credit.owed&&credit.reserved)note(pay,'Khoản nợ phát sinh khi nhận hàng.');
    return;
  }
  if(!qiCourier){
    const group=qiNode(root,'div','qi-freight-enable');
    note(group,'Bật giao hàng sẽ lưu và tải lại trò chơi, đồng thời khóa Tỉ thí.');
    const b=primary(group,'Bật giao hàng và tải lại',async()=>{
      b.disabled=true;
      const err=await qiSetDelivery(true);
      if(err){note(group,err,'qi-short');b.disabled=false}
    });
  }
  if(page==='Deliveries'){
    note(root,'Mọi kho · '+s.transit.length+' đơn chưa giao');
    const incoming=qiNode(root,'ul','qi-freight-log');
    for(const p of s.transit){
      const g=qiNode(incoming,'li'),dest=ds.find(x=>x.key===p.destination);
      qiNode(g,'strong','qi-headtext',herbName(p.itemId)+' ×'+p.qty);
      note(g,p.from+' → '+(dest?.name||'Kho không khả dụng'));
      note(g,qiMoney(p.total)+(p.clan?' linh thạch tạm giữ trong hạn mức':' linh thạch đã trả trước')+' · '+(p.held||'Đến sau '+duration(Math.max(0,p.due-run.nam))),p.held?'qi-short':'qi-ok');
      if(p.held){
        note(g,'Hãy dọn kho hoặc bổ sung ngân khố rồi để thời gian trôi tiếp. Tạm dừng đặt hàng hằng tháng để tránh đặt lại.');
        qiButton(g,p.clan?'Hủy và hoàn hạn mức':'Hủy và hoàn tiền',()=>act({kind:'cancel',key:p.key},true));
      }
    }
    if(s.history.length){
      qiNode(root,'strong','qi-subhead','Hoạt động gần đây');
      const history=qiNode(root,'ul','qi-freight-log');
      for(const a of s.history)qiNode(history,'li','qi-meta','Năm '+Math.floor(a.at)+' · '+a.msg);
    }else if(!s.transit.length)note(root,'Lịch sử đặt hàng, giao hàng và trả nợ sẽ hiện ở đây.');
    return;
  }
  if(!d){note(root,'Hãy xây động phủ có kho đồ để đặt mục tiêu.');return}
  const reset=()=>{state.freightSort='priority';state.freightGrade='all';state.freightFilter='all';state.expandedId=null};
  state.freightKey=d.key;
  qiFreightSelect(root,'Nơi nhận hàng',ds.map(x=>[x.key,x.name]),d.key,v=>{state.freightKey=v;reset();refresh(true)});
  for(const old of s.plans.filter(x=>!ds.some(y=>y.key===x.destination)&&x.targets.length)){
    const lost=qiNode(root,'div','qio-line');note(lost,'Kho không khả dụng · '+old.targets.length+' mục tiêu','qi-short');
    if(old.enabled)qiButton(lost,'Tạm dừng kế hoạch cũ',()=>act({kind:'pause',destination:old.destination}));
    if(!rows.length)qiButton(lost,'Chuyển mục tiêu đến đây',()=>act({kind:'recover',old:old.destination},true));
  }
  const add=qiNode(root,'details','qi-freight-add');add.open=!rows.length;
  qiNode(add,'summary','qi-headtext','Thêm nguyên liệu hoặc nhập bí phương');
  const fields=qiNode(add,'div','qio-group');
  const search=qiNode(fields,'input','qi-input qi-find');search.type='search';search.placeholder='Tìm nguyên liệu';search.setAttribute('aria-label','Tìm nguyên liệu');
  const choices=qiNode(fields,'div');let selected='';
  const catalog=[...tt.content.items.values()].filter(i=>qiStandingMaterial(i.id)).sort((a,b)=>a.ten.localeCompare(b.ten));
  const quantity=qiNode(fields,'div','qi-freight-quantity');
  const lab=qiNode(quantity,'label','qio-field','Số lượng mục tiêu'),target=qiNode(lab,'input','qi-input');
  Object.assign(target,{type:'number',min:1,max:99999,step:1,inputMode:'numeric',value:'1'});
  target.setAttribute('aria-label','Số lượng mục tiêu');
  const error=note(fields,'','qi-short');
  const submit=primary(quantity,'Thêm mục tiêu',()=>{
    const qty=Number(target.value);
    if(!selected||!qiStandingInt(qty,99999)||qty<1){error.textContent='Hãy chọn nguyên liệu và nhập số từ 1 đến 99.999.';return}
    reset();state.movedId=selected;
    act({kind:'targets',rows:[{id:selected,qty}]});
  });
  const choose=id=>{
    selected=id;
    const old=rows.find(r=>r.id===id);
    target.value=old?.target??1;
    submit.textContent=old?'Cập nhật mục tiêu':'Thêm mục tiêu';
    submit.disabled=!id;error.textContent='';
  };
  function filter(){
    const query=qiNorm(search.value.trim());
    // The native selector must include the entire catalogue on Android.
    const matches=query?catalog.filter(i=>qiNorm(i.ten).includes(query)):catalog;
    choices.replaceChildren();
    const next=matches.some(i=>i.id===selected)?selected:matches[0]?.id||'';
    if(next!==selected||!next)choose(next);
    if(matches.length)qiFreightSelect(choices,'Nguyên liệu',matches.map(i=>[i.id,i.ten]),selected,choose);
    else note(choices,'Không tìm thấy nguyên liệu phù hợp.');
  }
  search.oninput=filter;filter();
  const found=qiStandingRecipeTargets(run,book);
  const imp=qiButton(fields,'Nhập bí phương đang theo dõi',()=>{reset();act({kind:'targets',rows:found.rows,merge:true},true)});
  imp.disabled=!found.rows.length||found.rows.length>qiStandingLimit;
  if(found.skipped)note(fields,'Ghim nguyên liệu tùy chọn trong mục Theo dõi. Đã bỏ qua '+found.skipped+'.');
  if(!rows.length)return;
  const tools=qiNode(root,'div','qi-freight-actions');
  const monthly=qiCheck(tools,'Hằng tháng',active,on=>act(on?
    {kind:'settings',clan:credit?.key,payer:'clan',enabled:true,pouch:plan.pouch}:{kind:'pause'}));
  monthly.disabled=!active&&(!credit||!qiCourier);
  monthly.setAttribute('title','Đặt hàng hằng tháng bằng tín dụng gia tộc');
  qiCheck(tools,'Tính cả túi',plan.pouch,on=>act({kind:'pouch',pouch:on}));
  primary(tools,'Đặt ngay',()=>act({kind:'run',payer:'clan',clan:credit?.key},true)).disabled=!credit||!qiCourier;
  if(!credit)note(root,'Chỉ gia chủ mới được đặt hàng bằng tín dụng.');
  else if(plan.payer==='personal')note(root,'Đã tạm dừng các mục tiêu cũ. Chọn “Hằng tháng” để đặt hàng bằng tín dụng gia tộc.');
  else if(!credit.available)note(root,credit.free?'Ngân khố đã dành hết cho các đơn hàng.':'Đã hết hạn mức. Hãy xem mục Thanh toán.','qi-short');
  const area=qiNode(root,'section','qi-plan qi-stock-plan qi-freight-stock');
  const sort=state.freightSort||'priority',filterBy=state.freightFilter||'all';
  const grades=qiStockGrades(rows);
  const grade=grades.some(g=>String(g.id)===state.freightGrade)?state.freightGrade:'all';
  const visible=qiStockView(rows,sort,grade,filterBy,null);
  const browsing=sort!=='priority'||grade!=='all'||filterBy!=='all';
  const controls=qiNode(area,'div','qi-stock-tools');
  function pick(key,label,options,value,field){
    const sel=qiFreightSelect(controls,label,options,value,v=>{state[field]=v;state.expandedId=null;refresh()},'qi-stock-'+key);
    sel.dataset.active=String(value!==options[0][0]);
  }
  pick('sort','Sắp xếp theo',[['priority','Ưu tiên'],['high','Phẩm ↓'],['low','Phẩm ↑'],['name','Tên A–Z'],['gap','Thiếu nhất'],['stock','Hiện có ↑']],sort,'freightSort');
  pick('grade','Lọc theo phẩm',[['all','Mọi phẩm'],...grades.map(g=>[String(g.id),g.name])],grade,'freightGrade');
  pick('filter','Lọc theo trạng thái mục tiêu',[['all','Tất cả'],['short','Thiếu'],['covered','Đã đủ']],filterBy,'freightFilter');
  const ids=rows.map(r=>r.id);
  const reorder=list=>act({kind:'priority',ids:list});
  if(browsing){
    const bar=qiNode(area,'div','qi-stock-status');
    qiNode(bar,'span','',visible.length+' / '+rows.length);
    if(sort!=='priority'){
      const ordered=[...ids],slots=visible.map(v=>v.index).sort((a,b)=>a-b);
      visible.forEach((v,i)=>ordered[slots[i]]=v.row.id);
      qiButton(bar,'Đặt thứ tự ưu tiên',()=>{reset();reorder(ordered)},'qi-use-priority').disabled=ordered.every((id,i)=>id===ids[i]);
    }
    qiButton(bar,'Đặt lại',()=>{reset();refresh()},'qi-stock-reset');
  }
  const table=qiNode(area,'table','qi-stock-table'+(browsing?' qi-browsing':''));
  table.setAttribute('aria-label','Mức dự trữ nguyên liệu');
  const cg=qiNode(table,'colgroup');
  for(const cls of ['','qi-col-prio','qi-col-now','qi-col-goal'])qiNode(cg,'col',cls);
  const tr=qiNode(qiNode(table,'thead'),'tr');
  for(const text of ['Nguyên liệu',browsing?'Hạng':'Ưu tiên','Có','Mức'])qiNode(tr,'th','',text).scope='col';
  const body=qiNode(table,'tbody');
  if(!visible.length)qiNode(qiNode(body,'tr','qi-no-results'),'td','','Không có kết quả. Hãy đổi bộ lọc hoặc chọn Đặt lại.').colSpan=4;
  const moved=state.movedId;delete state.movedId;
  for(const {row:r,index:i} of visible){
    const {id,now,target:n,expected,grade:g,check:c}=r,name=herbName(id);
    const open=state.expandedId===id;
    const item=qiNode(body,'tr','qi-planned'+(open?' qi-shown':'')+(moved===id?' qi-moved':''));
    item.dataset.qiStockId=id;item.dataset.qiGrade=g.id;
    if(g.id>1)item.style.setProperty('--qi-grade','var(--pham-'+g.id+',var(--muc,#302e26))');
    const cell=qiNode(item,'th');cell.scope='row';
    const group=qiNode(cell,'div','qi-stock-label');
    const toggle=()=>{state.expandedId=open?null:id;refresh()};
    const icon=safe('biểu tượng nguyên liệu',()=>tt.src['hud/art/assets']?.itemIcon?.(id));
    if(icon){
      const b=qiButton(group,'',toggle,'qi-stock-icon');
      b.setAttribute('aria-label','Chi tiết về '+name);b.setAttribute('aria-expanded',String(open));
      const img=qiNode(b,'img','qi-freight-icon');
      img.alt='';img.loading='lazy';img.onerror=()=>b.remove();img.src=icon;
    }
    const label=qiNode(group,'div');
    qiButton(label,name,toggle,'qi-stock-name').setAttribute('aria-expanded',String(open));
    const problem=c.need&&(c.reason||r.note);
    const sub=problem&&problem!=='Đang chờ đơn đã đặt'?problem:c.need?'Thiếu '+c.need:c.pending?'Đã đặt':'Đã đủ';
    const detail=qiNode(label,'small');
    qiNode(detail,'span','qi-grade-text',g.name);detail.append(' · '+sub);
    const priority=qiNode(item,'td');
    if(browsing)qiNode(priority,'span','qi-stock-rank','#'+(i+1));
    else{
      const rank=qiNode(priority,'div','qi-rank');
      for(const step of [-1,1]){
        const dest=i+step;
        const b=qiButton(rank,'',()=>{
          const copy=ids.slice();copy.splice(i,1);copy.splice(dest,0,id);
          state.movedId=id;reorder(copy);
        },step<0?'qi-up':'qi-down');
        qiFreightArrow(b,step<0);
        b.disabled=dest<0||dest>=ids.length;
        b.setAttribute('aria-label','Chuyển '+name+(step<0?' lên':' xuống'));
      }
    }
    const current=qiNode(item,'td','qi-current',now);
    current.dataset.met=now>=n?'yes':expected>=n?'soon':'no';
    current.title=c.store+' trong kho · '+c.pouch+' tính từ túi đồ';
    if(expected>now)qiNode(current,'small','qi-harvest-total','→ '+expected);
    const input=qiNode(qiNode(item,'td'),'input');
    Object.assign(input,{type:'number',inputMode:'numeric',min:0,max:99999,step:1,value:n});
    input.setAttribute('aria-label','Mục tiêu cho '+name);
    input.onfocus=()=>input.select();
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}else if(e.key==='Escape'){input.value=n;input.blur()}};
    input.onblur=()=>{
      if(input.value===''||Number(input.value)===n){input.value=n;return}
      const qty=Number(input.value);
      if(!qiStandingInt(qty,99999)){input.value=n;input.reportValidity();return}
      const result=qiStandingAction({destination:d.key,kind:'targets',rows:[{id,qty}]});
      if(!result.ok)state.freightMessage=result;
      // Let the next control receive its tap before replacing the table.
      setTimeout(()=>{
        if(!root.isConnected)return;
        if(root.contains(document.activeElement)&&document.activeElement?.matches('input[type=number],input[type=search]')){
          document.activeElement.addEventListener('blur',()=>setTimeout(()=>{if(root.isConnected)refresh()},120),{once:true});
        }else refresh(!result.ok);
      },120);
    };
    if(open){
      const info=qiNode(qiNode(body,'tr','qi-stock-expanded'),'td');info.colSpan=4;
      const details=qiNode(info,'div','qi-stock-counts');
      qiNode(details,'b','',c.store+' trong kho'+(plan.pouch?' · '+c.pouch+' trong túi':'')+' · '+c.pending+' đã đặt');
      if(plan.pouch&&(c.pickup||c.other))note(details,c.pickup+' chờ đến lấy · '+c.other+' đang giao đến kho khác');
      qiButton(details,'Xóa mục tiêu',()=>{state.expandedId=null;act({kind:'targets',rows:[{id,qty:0}]})},'qi-remove');
    }
    if(moved===id)requestAnimationFrame(()=>{if(item.isConnected)item.scrollIntoView({block:'nearest'})});
  }
  note(area,'Nhấn vào nguyên liệu để xem chi tiết. Đặt mức về 0 để xóa mục tiêu.');
}

// Register outside linked storage and mansion transfer so the native tabs
// remain intact and the destination always starts at the physical store.
function qiSetupLogisticsEntry(handle){
  const path='hud/screens/ManDongPhu',R=tt.React,h=R.createElement,L=tt.core.index;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names?.includes('StorageModal'))||
     !['dongPhuCua','dongPhuTai'].every(k=>typeof L[k]==='function'))return;
  // Keep the same host through save updates so typing and scrolling survive.
  function Logistics({slot}){
    const ref=R.useRef(null);
    R.useLayoutEffect(()=>{
      const host=ref.current;
      const off=safe('hiển thị hậu cần',()=>qiMountLogistics(host,slot));
      return ()=>{if(typeof off==='function')off();host.replaceChildren()};
    },[slot]);
    return h('div',{ref,className:'qi-logistics-inline'});
  }
  // Only compact this store's native tab bar. Other menus share TradeModal.
  const style=h('style',null,`
    .ui-trade .ui-tabs.ui-tabs-box:has(.qi-logistics-tab)>button[role=tab]{
      padding-inline:clamp(3px,calc(6vw - 14px),14px);flex:1 0 auto;min-height:36px
    }
    @media(max-width:359px){
      .ui-trade .ui-tabs.ui-tabs-box:has(.qi-logistics-tab)>button[role=tab]{
        padding-inline:2px;font-size:calc(12px * var(--co-chu,1))
      }
    }`);
  handle.patch(path,'StorageModal',original=>function(props){
    const panel=original.apply(this,arguments);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [selected,select]=R.useState(null);
    if(!ready||!panel?.props?.tabs||!props?.store||!props.run)return panel;
    return safe('hậu cần kho đồ',()=>{
      const {run,store}=props,slot=run.viTri,ctx={...tt.game.env,run,content:tt.content};
      // The sect Quiet Room shares StorageModal but is a separate inventory.
      if(!qiAllCaves(ctx).some(c=>c.slot===slot&&c.dp.kho===store))return panel;
      const p=panel.props,key='qi-logistics-'+slot,active=selected===key;
      const logistics={key,label:h('span',{className:'qi-logistics-tab'},'Hậu cần'),
        entries:[],custom:h(Logistics,{slot}),quickAction:false,filters:false};
      const tabs=[...p.tabs];
      const mansion=tabs.findIndex(t=>typeof t?.key==='string'&&t.key.startsWith('qi-mansion-'));
      tabs.splice(mansion<0?tabs.length:mansion,0,logistics);
      return R.cloneElement(panel,{tabs,tab:active?key:p.tab,
        onTabChange:id=>{select(id===key?key:null);p.onTabChange?.(id)},
        notice:h(R.Fragment,null,style,!active&&p.notice),
        ...(active?{intro:null,headerActions:null}:{})});
    },panel);
  });
}

function qiOrderForm(parent,state,render){
  const run=tt.state().run;
  const pending=qiPending(run),enabled=qiDeliveryReady(),supported=qiSetupAvailable();
  const add=(p,tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    p.append(el);return el;
  };
  function button(p,text,cls,fn){
    const b=add(p,'button','qi-btn '+cls,text);
    b.type='button';b.onclick=fn;return b;
  }
  const note=(p,text)=>add(p,'div','qi-meta',text);
  const cost=n=>Number(n).toLocaleString('vi-VN')+' linh thạch';
  const root=add(parent,'section','qi-delivery');
  let busy=false;
  const title=add(root,'div','qio-line');
  add(title,'b','qi-subhead','Giao hàng trả trước');
  if(qiStanding(run).transit.length)note(root,'Đơn định kỳ · '+qiStanding(run).transit.length+' đơn đang chờ. Xem Hậu cần → Giao hàng.');
  add(title,'span','qi-amount qi-ok',cost(run.nhanVat.linhThach));
  const status=add(root,'div','qio-status');
  status.setAttribute('role','status');
  function notice(text,error=false){
    status.textContent=text;
    status.className='qio-status '+(error?'qi-short':'qi-ok');
    if(text)queueMicrotask(()=>{if(status.isConnected)status.scrollIntoView?.({block:'nearest'})});
  }
  if(state.orderNotice){notice(state.orderNotice);delete state.orderNotice}
  async function toggle(b){
    if(busy||!root.isConnected)return;
    busy=true;b.disabled=true;
    try{
      const error=await qiSetDelivery(!enabled);
      if(error)notice(error,true);else return;
    }catch{notice('Không đổi được thiết lập giao hàng. Hãy kiểm tra bản lưu rồi thử lại.',true)}
    busy=false;b.disabled=false;
  }
  if(enabled||pending.length){
    const line=add(root,'div','qio-line');
    add(line,'strong','',pending.length?'Đang chờ · '+pending.length:'Không có đơn đang chờ');
    if(supported)add(line,'span','qi-meta','Số đơn '+qiUsed(run)+' / '+qiMaxOrders());
    if(run.orders?.length)note(root,'Đơn nhận tại cửa hàng cũng tính vào giới hạn này.');
  }
  for(const p of pending){
    const row=add(root,'div','qi-group qio-group');
    add(row,'strong','qi-headtext',p.name+' ×'+p.qty);
    note(row,p.shop+' → '+p.destination);
    const line=add(row,'div','qio-line');
    add(line,'span','qi-meta','Đã trả '+cost(p.total));
    add(line,'strong',p.held?'qi-short':'qi-ok',p.held?'Chờ chỗ trống':p.remaining>0?'Còn '+duration(p.remaining):'Đã đến hạn');
    if(!p.held)continue;
    note(row,'Kho đã đầy. Hãy dọn trống một ô rồi cho thời gian trôi qua, hoặc yêu cầu hoàn lại toàn bộ linh thạch.');
    if(!enabled)continue;
    const actions=add(row,'div','qio-line');
    button(actions,'Yêu cầu hoàn tiền','qi-remove',()=>{
      actions.replaceChildren();
      button(actions,'Chờ tiếp','',render);
      const refund=button(actions,'Hoàn '+cost(p.total),'qi-remove',()=>{
        if(busy||!refund.isConnected)return;
        const current=qiPending(tt.state().run).find(x=>x.key===p.key);
        if(!current?.held||current.total!==p.total){render();return}
        busy=true;refund.disabled=true;
        try{
          const result=qiRefund(p.key);
          if(result?.ok){state.orderNotice=result.message;render();return}
          notice(result?.message||'Không thể hoàn tiền cho đơn này. Hãy kiểm tra tình trạng giao hàng.',true);
        }catch{notice('Hãy kiểm tra số linh thạch và tình trạng giao hàng trước khi thử lại.',true)}
        busy=false;refund.disabled=false;
      });
    });
  }
  qiDeliveryHistory(root,run,render);
  const guide=add(root,'div','qi-group qio-group');
  add(guide,'strong','qi-headtext','Cách gửi hàng');
  note(guide,'Tại cửa hàng, chọn món và số lượng trong mục Mua hoặc Đặt hàng. Chọn giao hàng đến tĩnh thất tông môn hoặc kho phủ đệ, rồi xác nhận trả đủ linh thạch.');
  note(guide,'Hàng được giao tự động, không mất phí. Nếu thương nhân không tìm được hàng hoặc ngươi mất nơi nhận, toàn bộ linh thạch sẽ được hoàn lại.');
  if(!enabled){
    add(guide,'div','qi-short','Khi bật giao hàng, trò chơi sẽ lưu và tải lại.');
    if(supported)button(guide,'Bật và tải lại','qio-primary',e=>toggle(e.currentTarget));
    else note(guide,'Phiên bản này chưa hỗ trợ giao hàng.');
  }else{
    const footer=add(root,'div','qio-line');
    note(footer,'Đã tắt Tỉ thí PvP');
    const off=button(footer,'Tắt và tải lại','qio-disable',e=>toggle(e.currentTarget));
    if(pending.length){off.disabled=true;note(root,'Hãy xử lý hết các đơn đang chờ trước khi tắt.')}
  }
}
// 0.3.5 passes an item card directly. In 0.3.6 the card shares a
// Fragment with "Mark to find". Only accept one distinct item from
// the selected side card, never IDs belonging to the sibling controls.
function qiOrderItemId(side,R){
  const ids=new Set();
  function visit(node){
    if(Array.isArray(node))node.forEach(visit);
    else if(node?.type===R.Fragment)visit(node.props.children);
    else if(node?.props?.it?.id)ids.add(node.props.it.id);
  }
  visit(side);
  if(ids.size===1)return ids.values().next().value;
}
// Add a separate action to the native Place Order tab. The shop still
// owns selection, stock, maximum quantity, deposit and pickup actions.
function setupStoreUI(handle) {
  const path='hud/screens/shop/ShopExtras';
  if(!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('OrderPanel')))return;
  handle.patch(path,'OrderPanel',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!live||!tree||!props?.view?.order?.allowed)return tree;
    return safe('nút giao hàng ở cửa hàng',()=>{
      const R=tt.React,body=tree.props.children,id=qiOrderItemId(tree.props.side,R);
      if(!id||!Array.isArray(body))return tree;
      // The native panel only renders its quantity and price block when
      // this shop has connections and can accept the selected order.
      const fields=body.find(el=>el?.type===R.Fragment&&Array.isArray(el.props?.children));
      const pick=fields?.props.children.find(el=>el?.props?.className==='ui-shop-pick-row');
      const rows=pick?.props.children?.props?.children;
      if(!Array.isArray(rows))return tree;
      const step=rows[0]?.props?.children?.find?.(el=>el?.props?.min===1&&el.props.max);
      const qty=step?.props.value??1;
      if(!Number.isSafeInteger(qty)||qty<1||rows[0]&&!step)return tree;
      const run=tt.state().run,slot=run?.active?.slot??run?.viTri;
      const encId=props.view.encounterId??run?.active?.id;
      if(!slot||!encId)return tree;
      const ready=qiDeliveryReady();
      const button=R.createElement('button',{
        key:'qi_delivery',type:'button',className:'nut-nho qi-delivery-link',
        style:{marginTop:5,minHeight:34,color:ready?'#145747':undefined},
        onClick:e=>{
          e.stopPropagation();
          safe('lựa chọn giao hàng',()=>qiOpenDelivery(id,qty,slot,encId));
        }
      },ready?'Trả trước và giao hàng…':'Tùy chọn giao hàng');
      const standing=R.createElement('button',{key:'qi_standing',type:'button',className:'nut-nho',style:{minHeight:34},onClick:e=>{e.stopPropagation();qiOpenTracker({standing:true})}},'Hậu cần');
      const block=R.cloneElement(pick.props.children,{},...rows,button,standing);
      const next=R.cloneElement(pick,{},block);
      const group=R.cloneElement(fields,{},...fields.props.children.map(el=>el===pick?next:el));
      return R.cloneElement(tree,{},...body.map(el=>el===fields?group:el));
    },tree);
  });
}
// The shop passes the native quote and the selected stack to TradeModal.
// Extend only a normal spirit-stone Buy tab. Its native action, price,
// confirmation, shortcuts and other tabs must remain intact.
function setupStockUI(handle) {
  const path='hud/ui/TradeModal';
  if(!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('TradeModal')))return;
  handle.patch(path,'TradeModal',original=>function(props,...args){
    const next=safe('nút giao hàng khi mua',()=>{
      const view=props.notice?.props?.view;
      if(!live||!view?.offers?.length||view.treasury||view.currency!=='linh_thach')return props;
      const active=tt.state().run?.active;
      if(!active?.slot||active.id!==view.encounterId)return props;
      const buy=props.tabs.find(tab=>tab.key==='buy');
      if(!buy?.totalOf||buy.detailActions)return props;
      let quoted;
      const tab={...buy,
        totalOf(entry,qty){
          const amount=buy.totalOf(entry,qty);
          quoted={entry,qty,amount};
          return amount;
        },
        detailActions(entry){
          return safe('giao hàng có sẵn',()=>{
            if(entry!==quoted?.entry||entry.lockedReason||entry.short||entry.priceInput)return null;
            const offer=view.offers.find(o=>String(o.index)===entry.key&&o.itemId===entry.item?.id);
            if(!offer||offer.currency!=='linh_thach'||offer.treasuryStones||offer.lockedReason||
              offer.fake||offer.treasure||!offer.stock)return null;
            const {qty,amount}=quoted;
            if(!Number.isInteger(qty)||qty<1||qty>offer.maxQty||!(amount>0))return null;
            const ready=qiDeliveryReady();
            return tt.React.createElement('button',{
              type:'button',className:'nut-nho qi-stock-delivery',
              style:{minHeight:34,color:ready?'#145747':undefined},
              onClick:e=>{
                e.stopPropagation();
                safe('thanh toán hàng có sẵn',()=>qiOpenStockDelivery(offer.itemId,qty,active.slot,view.encounterId,offer.index));
              }
            },ready?'Mua và giao hàng…':'Tùy chọn giao hàng');
          },null);
        }
      };
      return {...props,tabs:props.tabs.map(t=>t===buy?tab:t)};
    },props);
    return original.call(this,next,...args);
  });
}

// Revalidate against the live offer. Quantity is the number of purchases,
// which can differ from the number of units in a bundled offer.
function qiStockQuote(ctx,{slot,encId,itemId,qty,offerIndex}) {
  const active=ctx.run?.active,lib=tt.core.index;
  if(!active||!slot||!encId||active.slot!==slot||active.id!==encId||active.hang)
    return {error:'Hãy trở lại cửa hàng và chọn lại món này.'};
  if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(offerIndex)||offerIndex<0)
    return {error:'Hãy chọn vật phẩm và số lượng hợp lệ.'};
  const view=lib.viewShop(ctx);
  const offer=view?.offers?.find(o=>o.index===offerIndex&&o.itemId===itemId);
  if(!offer||view.encounterId!==encId||view.treasury||view.currency!=='linh_thach'||
    offer.currency!=='linh_thach'||offer.treasuryStones||offer.fake||offer.treasure)
    return {error:'Cửa hàng không giao món này.'};
  if(offer.lockedReason)return {error:offer.lockedReason};
  const units=qty*offer.perBuy;
  if(!Number.isSafeInteger(units)||units<1||units>offer.stock||qty>offer.maxQty)
    return {error:'Không đủ hàng hoặc linh thạch. Hãy chọn số lượng ít hơn.'};
  const total=lib.shopBuyQuote(ctx,offerIndex,qty);
  if(!Number.isSafeInteger(total)||total<=0||total>ctx.run.nhanVat.linhThach)
    return {error:'Hãy kiểm tra giá hiện tại và số linh thạch đang có.'};
  return {total,units};
}

// Call from game.act. Throw on checkout or shipping errors so the game
// discards the transaction. Native shopBuy owns stock, discounts, log,
// patron status and the possibility of receiving an undetected fake.
function qiBuyStock(ctx,order) {
  if(ctx.readOnly)return {error:'Phải đến cửa hàng mới mua được.'};
  const quote=qiStockQuote(ctx,order);
  if(quote.error)return quote;
  if(quote.total!==order.total)return {error:'Giá đã thay đổi. Hãy kiểm tra lại trước khi mua.'};
  const nv=ctx.run.nhanVat,before={...nv.tuiDo},worn=nv.trangBi&&{...nv.trangBi},stones=nv.linhThach;
  const reason=tt.core.index.shopBuy(ctx,order.offerIndex,order.qty);
  if(reason)return {error:String(reason)};
  const changed=Object.keys(nv.tuiDo).filter(k=>nv.tuiDo[k]!==before[k]);
  const id=changed[0],units=quote.units;
  const item=id&&ctx.content.items.get(id);
  if(changed.length!==1||!item||nv.tuiDo[id]-(before[id]??0)!==units||
    Object.keys(before).some(k=>!(k in nv.tuiDo))||stones-nv.linhThach!==quote.total||
    !(id===order.itemId||item.fake_of===order.itemId||id==='item.do_gia'))
    throw new Error('Không thể gộp đơn này thành một kiện để giao. Hãy mua trực tiếp.');
  if(before[id])nv.tuiDo[id]=before[id];
  else delete nv.tuiDo[id];
  // The base game auto-equips tools if a slot is empty. A parcel must
  // not leave a ghost tool or change the buyer's pouch capacity.
  if(worn)nv.trangBi=worn;
  else delete nv.trangBi;
  return {id,units};
}
// Both delivery paths require the player's actual open shop. No map action
// can create an order. Recompute its price and availability on confirmation.
function qiOpenDelivery(itemId,qty,slot,encId){
  qiCounter({itemId,qty,slot,encId,stock:false});
}
function qiOpenStockDelivery(itemId,qty,slot,encId,offerIndex){
  qiCounter({itemId,qty,slot,encId,offerIndex,stock:true});
}
function qiCounter(order){
  if(!qiCourier){qiOpenTracker({});return}
  const preview=read(ctx=>{
    const run=ctx.run;
    if(!qiAtCounter(ctx,order))return {error:'Hãy trở lại cửa hàng để chọn giao hàng.'};
    const issue=qiBlock(run);
    if(issue)return {error:issue};
    const choices=qiDestinations(ctx);
    if(!choices.length)return {error:'Cần có tĩnh thất tông môn hoặc kho phủ đệ để nhận hàng.'};
    let quote;
    if(order.stock)quote={...qiStockQuote(ctx,order),wait:1/12};
    else{
      if(qiDuplicate(run,order,order.itemId))return {error:'Ngươi đã đặt món này ở đây rồi.'};
      const o=qiLocalOrder(ctx,order);
      if(!o?.offered||order.qty>o.maxQty)return {error:'Cửa hàng tạm thời không nhận đơn này.'};
      quote={total:o.price*order.qty,units:order.qty,wait:o.wait};
    }
    if(quote.error)return quote;
    return {...quote,now:run.nam,stones:run.nhanVat.linhThach,shop:ctx.content.encounters.get(order.encId).ten,
      destinations:choices.map(d=>({key:d.key,name:d.name,space:d.room(order.itemId),sect:d.type==='Quiet Room'}))};
  });
  qiModal('Giao hàng trả trước',(host,dialog)=>{
    const panel=qiNode(host,'div','qi-targets');
    const el=qiNode(panel,'div','qi-delivery');
    const close=()=>dialog.close();
    if(!preview||preview.error){
      qiNode(el,'p','qi-short',preview?.error||'Cửa hàng hiện không thể giao hàng.');
      qiButton(el,'Về cửa hàng',close);return;
    }
    const {shop,now,units,total,stones,wait,destinations}=preview;
    const group=qiNode(el,'div','qi-group qio-group');
    qiNode(group,'span','qi-meta',shop+' · '+(order.stock?'Có sẵn':'Hàng đặt riêng'));
    qiNode(group,'b','qi-headtext',herbName(order.itemId)+' ×'+units);
    const line=qiNode(group,'div','qio-line');
    qiNode(line,'strong','qi-ok',total.toLocaleString('vi-VN')+' linh thạch');
    qiNode(line,'b','','Dự kiến sau '+duration(wait));
    const label=qiNode(group,'label','qio-field');
    qiNode(label,'b','qi-subhead','Nơi nhận');
    const pick=qiSelect(label,'Nơi nhận',destinations.map(d=>[d.key,d.name]),destinations[0].key,change,'qi-input qio-destination');
    const warning=qiNode(group,'span','qi-short');
    const risk=qiNode(group,'span','qi-meta');
    function change(){
      const dest=destinations.find(d=>d.key===pick.value);
      warning.textContent=dest?.space?'':'Kho đã đầy. Hàng sẽ được giữ lại đến khi kho có chỗ trống.';
      warning.hidden=!!dest?.space;
      risk.textContent=dest?.sect?'Nếu ngươi đi vắng lâu, đồ trong tĩnh thất có thể bị trộm.':'';
      risk.hidden=!dest?.sect;
    }
    change();
    qiNode(group,'div','qi-meta','Trả đủ ngay khi đặt, miễn phí giao hàng. Khi hàng đến, hãy vào kho nhận.');
    qiNode(group,'div','qi-meta','Nếu không có hàng hoặc mất nơi nhận, ngươi sẽ được hoàn lại toàn bộ linh thạch. Nếu kho đầy, hàng sẽ chờ đến khi có chỗ.');
    const enough=stones>=total;
    qiNode(el,'div',enough?'qi-ok':'qi-short',enough?'Sau khi trả còn '+(stones-total).toLocaleString('vi-VN')+' linh thạch':'Còn thiếu '+(total-stones).toLocaleString('vi-VN')+' linh thạch');
    const status=qiNode(el,'div','qi-short');status.setAttribute('role','status');
    const actions=qiNode(el,'div','qio-line');
    qiButton(actions,'Hủy',close);
    let busy=false;
    const pay=qiButton(actions,'Trả '+total.toLocaleString('vi-VN')+' và giao hàng',()=>{
      if(busy||!pay.isConnected||!enough)return;
      busy=true;pay.disabled=true;
      const result=qiCheckout({...order,destination:pick.value,total,wait,now});
      if(!result.ok){status.textContent=result.message;return}
      el.replaceChildren();
      qiNode(el,'b','qi-ok','Đã lên lịch giao hàng');
      qiNode(el,'div','',result.message);
      qiNode(el,'div','qi-meta','Thông báo giao hàng sẽ hiện trên bản đồ. Xem biên nhận trong mục Theo dõi và giao hàng → Đơn hàng.');
      qiButton(el,'Về cửa hàng',close);
    },'qi-btn qio-primary qio-pay');
    pay.disabled=!enough;
  });
}
// The hunt picker prints its public drops as a single string. Split only
// the visible list, leaving risk, click actions and hidden rewards alone.
function setupHuntDrops(handle) {
  let huntRun,shown;
  const path='hud/screens/HuntTargets';
  if (!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('HuntChoice')))return;
  handle.patch(path,'HuntChoice',original=>function(props,...args){
    const enriched=live && safe('chiến lợi phẩm săn yêu',()=>{
      const R=tt.React, rows=props.children, last=Array.isArray(rows)&&rows[rows.length-1];
      const parts=last?.props?.children, summary=Array.isArray(parts)&&parts[parts.length-1];
      if(typeof summary!=='string'||!summary.includes(' · '))return;
      const name=rows.find(x=>x?.type==='b')?.props?.children;
      if (huntRun!==tt.state().run){shown=tt.game.huntTargets();huntRun=tt.state().run}
      const beast=shown.find(x=>x.ten===name&&x.drops?.length&&summary.endsWith(x.drops.join(', ')));
      if(!beast)return;
      const tail=beast.drops.join(', '),out=[summary.slice(0,-tail.length)];
      beast.drops.forEach((drop,i)=>{
        if(i)out.push(', ');
        out.push(R.createElement('span',{key:i,className:'qi-drop'},drop));
      });
      const updated=R.cloneElement(last,{},...parts.slice(0,-1),...out);
      return {...props,children:[...rows.slice(0,-1),updated]};
    });
    return original.call(this,enriched||props,...args);
  });
}
// Mark shared game renderers with the real item ID. Localized labels,
// sorted slots and prices are deliberately not used to identify an item.
const badgeTargets='.bnv-tt-anh.qi-item,.bnv-o.qi-item,.bnv-pham.qi-item,.bnv-tui [data-tui],.qi-small,b.ten-vat,.qi-drop,[data-qi-sale],[data-qi-tag],[data-qi-vessels],[data-qi-owned],[data-qi-copies]';
function identify(cls,item) {
  if(!item?.id) return cls;
  return (cls ? cls+' ' : '')+'qi-item qi-id-'+encodeURIComponent(item.id);
}
// Ghost Market • extend only the game's filtered offer bag. The shelf, tray,
// onAdd, Shift+click, availability checks and trade settlement stay native.
function qiGhostMarket(handle){
  const path='hud/screens/shop/BlackMarketPanel',R=tt.React,h=R.createElement;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names.includes('BagPanel')))return;
  const panels=tt.src['hud/screens/character/ItemInfo'];
  const Dialog=panels?.ItemFrame||panels?.KhungVat||tt.src['hud/ui/Modal']?.Modal;
  const Card=tt.src['hud/ui/ItemCard']?.ItemCard;
  if(!Dialog||!Card)return;
  const tagCache=new WeakMap();
  function tagsFor(it){
    if(tagCache.has(it))return tagCache.get(it);
    const lib=tt.core.index, filters=tt.core['character/item_filter'];
    const kinds=tt.core['character/meridians']||tt.core['character/kinh_mach'];
    const kind=(lib.itemKindName||kinds?.itemKindName)?.(it)||'Vật phẩm';
    const grade=(lib.gradeOfItem||tt.core['character/grades']?.gradeOfItem)?.(it)?.ten;
    const subs=filters?.subKindsPresent?.(it.loai,[it])||[];
    const elements=filters?.elementsPresent?.([it])||[];
    const traits=[...elements,...subs].filter(([k])=>k!=='rest').map(([,name])=>name);
    const short=traits.includes('Yêu đan')?'Yêu đan':({
      'Yêu tài':'Yêu tài','Đan dược':'Đan','Phù lục':'Phù','Linh dược':'Dược'
    }[kind]||kind);
    const extras=[...new Set(traits.filter(t=>t&&t!==kind&&t!==grade))];
    const tags={short,all:[kind,grade,...extras].filter(Boolean),extras};
    tagCache.set(it,tags);
    return tags;
  }
  function labels(tags,marked){
    return h('span',{className:'qi-gm-tags'},
      marked>0&&h('span',{className:'qi-gm-sale'},'Đánh dấu bán ×'+marked),
      ...tags.all.map(name=>h('span',{key:name},name)));
  }
  // Capture on the tile, not on its artwork. On Android the resulting
  // click can still land on the new dialog instead of the original tile.
  // Scrolling, cancellation and unmounting all dispose of pending timers.
  function usePress(inspect){
    const press=R.useRef(null);
    return R.useMemo(()=>{
      function stop(){
        clearTimeout(press.current?.timer);
        press.current=null;
        window.removeEventListener('click',guard,true);
        window.removeEventListener('pointerdown',stop,true);
      }
      function guard(e){
        const p=press.current;
        if(!p||!e.detail||e.pointerId>0&&e.pointerId!==p.pid)return;
        // A single synthesized click may hit the backdrop, the close button
        // or even an action inside the item card. Never forward that click.
        e.preventDefault();e.stopImmediatePropagation();stop();
      }
      function block(p){
        if(!p||p.block)return;
        clearTimeout(p.timer);p.block=true;
        // All three exit paths remove both listeners, even if no click fires.
        window.addEventListener('click',guard,true);
        window.addEventListener('pointerdown',stop,true);
      }
      function start(e){
        stop();
        const tile=e.target.closest?.('.ui-item-tile');
        if(!tile||e.button!==0||!e.isPrimary)return;
        const row=tile.closest('.qi-gm-row');
        if(!row)return;
        const p=press.current={pid:e.pointerId,x:e.clientX,y:e.clientY};
        try{tile.setPointerCapture(p.pid)}catch{}
        p.timer=setTimeout(()=>{
          if(press.current!==p||!tile.isConnected)return;
          block(p);
          inspect(row.dataset.goods);
        },450);
      }
      function move(e){
        const p=press.current;
        if(p&&e.pointerId===p.pid&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>10)block(p);
      }
      function finish(e){
        const p=press.current;
        if(p?.pid!==e.pointerId)return;
        clearTimeout(p.timer);
        // Touch browsers can synthesize a click after pointerup and lost capture.
        // Keep a guard ONLY for this gesture. A fresh press resets it immediately.
        if(p.block)p.timer=setTimeout(stop,750);
        else stop();
      }
      return {stop,events:{onPointerDownCapture:start,onPointerMoveCapture:move,onPointerUpCapture:finish,
        onPointerCancelCapture:finish,onLostPointerCapture:finish,onScroll:()=>block(press.current),
        onContextMenu:e=>{
          const row=e.target.closest?.('.qi-gm-row');
          if(!row)return;
          e.preventDefault();
          if(!press.current&&e.button===2&&e.nativeEvent.pointerType!=='touch')inspect(row.dataset.goods);
        }}};
    },[inspect]);
  }
  function Details({tile,bag,marked,close}){
    const {it,count,footer,dim}=tile.props;
    const row=bag.view.bag.find(r=>r.itemId===it.id);
    if(!row)return null;
    const reason=bag.reasonOf?.(row);
    const offered=row.count-count;
    // The native header already displays the kind and grade.
    const extras=tagsFor(it).extras;
    const status=h('div',{className:'qi-gm-status'},
      h('b',null,count+' còn lại · '+offered+' đã chọn'),
      reason?h('span',{className:'chu-do'},reason):!count?h('span',null,'Đã chọn cả chồng'):
      !dim&&h('span',null,'Giá trị trao đổi · ',footer,' mỗi món'));
    return h(Dialog,{title:'Chi tiết vật phẩm',modal:true,onClose:close,closeOnBackdrop:true,
        size:'sm',fit:true,className:'qi-gm-detail',
        footer:h('button',{className:'qi-sale-btn',type:'button',onClick:close},'Trở lại danh sách hàng')},
      h(Card,{it}),(marked>0||extras.length>0)&&labels({all:extras},marked),status);
  }
  let preferList=false;
  function Bag({grid,bag}){
    const [list,setList]=R.useState(preferList),[id,inspect]=R.useState(null);
    const {events,stop}=usePress(inspect);
    R.useLayoutEffect(()=>{window.addEventListener('blur',stop);
      return ()=>{stop();window.removeEventListener('blur',stop)};
    },[stop]);
    const marks=qiSaleMarks(tt.state().run);
    const tiles=grid.props.children;
    const selected=id&&Array.isArray(tiles)&&tiles.find(tile=>tile.props?.it?.id===id);
    const close=()=>inspect(null);
    const view=(name,value)=>h('button',{type:'button','aria-pressed':value===list,
      onClick:()=>setList(preferList=value)},name);
    return safe('nhãn ở Quỷ thị',()=>{
      const rows=!Array.isArray(tiles)?tiles:tiles.map(tile=>{
        const it=tile.props?.it;
        if(!it?.id)return tile;
        const tags=tagsFor(it),marked=marks[it.id];
        return h('div',{key:it.id,'data-goods':it.id,className:'qi-gm-row'},tile,
          h('button',{type:'button',className:'qi-gm-info','aria-haspopup':'dialog',
              'aria-label':'Chi tiết về '+it.ten+' · '+tags.all.join(' · '),
              onClick:()=>inspect(it.id)},
            list?h(R.Fragment,null,h('b',{className:'qi-gm-name'},it.ten),labels(tags,marked)):
              h('span',null,tags.short)));
      });
      return h(R.Fragment,null,
        h('div',{className:'qi-gm-bar'},h('span',null,'Nhấn để chọn · Giữ để xem'),
          h('div',{className:'qi-gm-views',role:'group','aria-label':'Cách hiển thị hàng'},
            view('Danh sách',true),view('Lưới',false))),
        R.cloneElement(grid,{...events,role:'group',
          className:grid.props.className+(list?' qi-gm-list':' qi-gm-grid'),children:rows}),
        selected&&h(Details,{tile:selected,bag,marked:marks[id],close}));
    },grid);
  }
  handle.patch(path,'BagPanel',base=>function(props,...rest){
    const tree=base.call(this,props,...rest);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    if(!ready||!tree||!Array.isArray(props?.view?.bag))return tree;
    return safe('túi đồ ở Quỷ thị',()=>{
      const kids=tree.props.children;
      const grid=Array.isArray(kids)&&kids.find(el=>el?.props?.className?.split?.(' ').includes('ui-bm-bag'));
      if(!grid)return tree;
      return R.cloneElement(tree,{},...kids.map(el=>el!==grid?el:h(Bag,{grid,bag:props,key:'qi-goods'})));
    },tree);
  });
}

function setupItems(handle) {
  safe('dấu trên ô vật phẩm',()=>handle.patch('hud/ui/itemTileLook','itemTileLook',base=>function(item,...args){
    const look=base.call(this,item,...args);
    return safe('mã ô vật phẩm',()=>({...look,className:identify(look.className,item)}),look);
  }));
  safe('tên vật phẩm',()=>handle.patch('hud/ui/Item','phamClass',base=>function(item,...args){
    const cls=base.call(this,item,...args);
    return safe('mã tên',()=>identify(cls,item),cls);
  }));
  // Some material pickers consist solely of an icon, with no item tile.
  // Keep the icon itself and its loading/error handlers intact.
  safe('nguyên liệu thu nhỏ',()=>handle.patch('hud/ui/ItemIcon','ItemIcon',base=>function(props){
    const icon=base.call(this,props);
    if(!live || !icon || !props.it?.id || props.size===undefined ||
       props.className?.includes('bnv-anh')) return icon;
    return safe('biểu tượng nguyên liệu',()=>{
      const R=tt.React;
      // Tiny glyphs inside text can't fit two symbols. Use the full item
      // card for those, and decorate standalone picker icons from 32px.
      const large=Number(props.size)>=32;
      if (!pouchView().tags.get(props.it.id) && !(large && qiVesselMask(props.it.id)))return icon;
      return R.createElement('span',{className:identify(large?'qi-small qi-vessel-icon':'qi-small',props.it)},icon);
    },icon);
  }));
}
function applyBadge(cell,use) {
  if (use) {
    if (cell.dataset.qiTag!==use.tag) cell.dataset.qiTag=use.tag;
    if(use.craft) {
      const other=use.tag.slice(gear.length).trim();
      if(cell.dataset.qiCraft!==other)cell.dataset.qiCraft=other;
    } else if (cell.hasAttribute('data-qi-craft')) delete cell.dataset.qiCraft;
    if (!cell.hasAttribute('data-qi-help') || cell.title!==cell.dataset.qiHelp)
      cell.dataset.qiOld=cell.getAttribute('title') || '';
    const help=[cell.dataset.qiOld,use.detail].filter(Boolean).join('\n');
    if (cell.dataset.qiHelp!==help) cell.dataset.qiHelp=help;
    if (cell.title!==help) cell.title=help;
  } else if (cell.hasAttribute('data-qi-tag')) {
    if (cell.title===cell.dataset.qiHelp) {
      if (cell.dataset.qiOld) cell.title=cell.dataset.qiOld;
      else cell.removeAttribute('title');
    }
    delete cell.dataset.qiOld;
    delete cell.dataset.qiTag;
    delete cell.dataset.qiCraft;
    delete cell.dataset.qiHelp;
  }
}
// A saved layout refers to an exact item ID, including its quality roll.
// The active layout's saved snapshot can be stale until the next switch.
// Its live pieces are already deducted by the game, so only count the rest.
function qiReserveForSale(nv,id) {
  const km=nv?.kinhMach;
  if(!km?.loadouts?.length || !(nv.tuiDo?.[id]>0))return false;
  if(km.manh?.some(p=>p.item===id))return false;
  return km.loadouts.some((layout,i)=>i!==(km.activeLoadout??0) &&
    layout?.pieces?.some(p=>p.item===id));
}
// Use live pieces for the active layout. Saved snapshots are plans, so a
// missing piece must never turn into an "already owned" or reserved item.
function qiLayoutNumbers(nv,id){
  const km=nv?.kinhMach,nums=[];
  if(!km?.loadouts?.length||!(nv.tuiDo?.[id]>0))return nums;
  const active=km.activeLoadout??0;
  km.loadouts.forEach((layout,i)=>{
    const pieces=i===active?km.manh:layout?.pieces;
    if(pieces?.some(p=>p.item===id))nums.push(String(i+1)+(qiSetName(i)?' · '+qiSetName(i):'')+(i===active?' (đang dùng)':''));
  });
  return nums;
}
function qiLayoutText(nums){
  return 'Bộ kinh mạch '+nums.join(', ');
}
function qiLayoutBanner(it){
  const nv=tt.state()?.run?.nhanVat;
  const copies=qiCarried(nv,it.id),lines=[];
  if(copies)lines.push(copies.text);
  const many=(nv?.kinhMach?.loadouts?.length||0)>=2;
  if(!many&&!copies)return null;
  const own=many?qiLayoutNumbers(nv,it.id):[];
  if(own.length)lines.push(qiLayoutText(own)+' · Giữ lại 1 bản');
  // The ownership tick groups qualities. Protection only applies to the
  // specific variant on the grid, never another copy of a different roll.
  const base=qiBase(it.id);
  for(const id of Object.keys(nv.tuiDo)){
    if(!many||id===it.id||qiBase(id)!==base)continue;
    const nums=qiLayoutNumbers(nv,id);
    if(nums.length)lines.push(qiLayoutText(nums)+' · Khác phẩm chất');
  }
  if(!lines.length)return null;
  const h=tt.React.createElement;
  return h('div',{className:'qi-layout-note',key:'qi-layout-note'},
    ...lines.map((line,i)=>h('div',{key:i},line)));
}
// These sellers bypass the usual Sell and Quick Sell panels. Limit their
// sale paths only, leaving storage, withdrawals, equipping and buying alone.
function qiOtherLayoutSales(handle){
  const paths=handle.patchable('core/');
  const has=(path,name)=>paths.some(f=>f.path===path&&f.names?.includes(name));
  const auction='core/encounter/auction',branch='core/admin/branch_shop',att='core/admin/leader_attendant';
  const last=(nv,id)=>qiReserveForSale(nv,id)&&nv.tuiDo[id]<=1;
  if(has(auction,'consignable')&&has(auction,'auctionConsign')){
    handle.patch(auction,'consignable',base=>function(ctx,...args){
      const rows=base.call(this,ctx,...args),nv=ctx.run.nhanVat;
      if(!nv?.kinhMach?.loadouts?.length||!Array.isArray(rows))return rows;
      return rows.map(row=>qiReserveForSale(nv,row.itemId)?{...row,count:row.count-1}:row)
        .filter(row=>row.count>0);
    });
    handle.patch(auction,'auctionConsign',base=>function(ctx,id,...args){
      if(last(ctx.run.nhanVat,id))return 'Đã giữ lại cho bộ kinh mạch đã lưu.';
      return base.call(this,ctx,id,...args);
    });
  }
  if(has(branch,'sellable'))handle.patch(branch,'sellable',base=>function(ctx,it,...args){
    return base.call(this,ctx,it,...args)&&!last(ctx.run.nhanVat,it.id);
  });
  // The attendant's bag is shared with storage. Only trim sale requests.
  // Both the preview and the final sale call this quote.
  if(has(att,'attendantSellQuote'))handle.patch(att,'attendantSellQuote',base=>function(ctx,org,seat,items,...args){
    const nv=ctx.run.nhanVat;
    if(nv?.kinhMach?.loadouts?.length&&items){
      let limited;
      for(const [id,qty] of Object.entries(items)){
        if(!qiReserveForSale(nv,id)||qty<nv.tuiDo[id])continue;
        limited??={...items};
        limited[id]=nv.tuiDo[id]-1;
      }
      if(limited)items=limited;
    }
    return base.call(this,ctx,org,seat,items,...args);
  });
}
function setupLayoutReserve(handle){
  const view='core/encounter/shop/view',trade='core/encounter/shop/trade';
  const hooks=handle.patchable('core/encounter/shop/');
  for(const [path,names] of [[view,['sellView','buildShopView']],[trade,['shopSellQuote','previewBulkSell']]]){
    if(!hooks.some(f=>f.path===path&&names.every(name=>f.names.includes(name))))
      throw Error('Bản game này chưa hỗ trợ tự giữ lại vật phẩm khi bán. Hãy dùng Khóa hết.');
  }
  // shopSell checks this row again on confirmation, including for stale requests.
  handle.patch(view,'sellView',original=>function(ctx,id,...rest){
    const row=original.call(this,ctx,id,...rest);
    if(!row||!qiReserveForSale(ctx.run.nhanVat,id))return row;
    const count=Math.max(0,row.count-1);
    return {...row,count,maxQty:Math.min(row.maxQty,count),
      lockedReason:count?row.lockedReason:(row.lockedReason||'Đã giữ lại cho bộ kinh mạch đã lưu.')};
  });
  handle.patch(view,'buildShopView',original=>function(...args){
    const shop=original.apply(this,args);
    if(!shop?.sells?.some(row=>row.count===0))return shop;
    return {...shop,sells:shop.sells.filter(row=>row.count!==0)};
  });
  handle.patch(trade,'shopSellQuote',original=>function(ctx,id,qty,...rest){
    const nv=ctx.run.nhanVat;
    if(qiReserveForSale(nv,id)){
      const spare=nv.tuiDo[id]-1;
      if(!spare)return 0;
      qty=Math.min(qty,spare);
    }
    return original.call(this,ctx,id,qty,...rest);
  });
  // Both the Quick Sell dialog and its transaction call previewBulkSell.
  // Give only this calculation a reduced inventory. Native filters, locks,
  // per-line holds, prices and shop funds still use the game's own logic.
  handle.patch(trade,'previewBulkSell',original=>function(ctx,opts,...rest){
    const nv=ctx.run.nhanVat;
    if(nv?.kinhMach?.loadouts?.length>1&&opts?.keepEach===0){
      let bag;
      for(const id of Object.keys(nv.tuiDo)){
        if(!qiReserveForSale(nv,id))continue;
        bag??={...nv.tuiDo};
        bag[id]--;
      }
      if(bag){
        const run={...ctx.run,nhanVat:{...nv,tuiDo:bag}};
        ctx=Object.create(ctx,{run:{value:run,enumerable:true}});
      }
    }
    return original.call(this,ctx,opts,...rest);
  });
}
// Sale marks are instructions for this character, keyed by exact item ID.
// A new copy or a new quality roll never increases a marked quantity.
function qiSaleMarks(run){
  return run?.modData?.[ID]?.saleMarks??{};
}
function qiSaleStock(nv,it){
  const L=tt.core.index,id=it.id;
  if(!L.canSellItem(it)||L.laNghichThien(it))return {qty:0,reason:'Không thể bán hàng loạt'};
  if(L.isItemLocked(nv,id))return {qty:0,reason:'Đã khóa'};
  const spare=L.soTrongO(nv,tt.content,id);
  if(spare<=0)return {qty:0,reason:'Đang trang bị'};
  const qty=Math.max(0,spare-Number(qiReserveForSale(nv,id)));
  return {qty,reason:qty?'':'Giữ cho bộ kinh mạch'};
}
function qiMarkSale(id,qty){
  const before=tt.state().run;
  if(!live||!before||before.ketThuc)return false;
  tt.game.modAction(ID,'sale_mark',{id,qty});
  return (qiSaleMarks(tt.state().run)[id]??0)===qty;
}
function qiRegisterMarks(handle){
  // Only change the mod's own JSON. A mark has no cost or time tick.
  handle.addAction('sale_mark',(ctx,change,data)=>{
    if(!live||ctx.readOnly||ctx.run?.ketThuc||!change)return 'khong_tick';
    const {id,qty}=change,it=ctx.content.items.get(id);
    if(!it||!Number.isSafeInteger(qty)||qty<0||qty>qiSaleStock(ctx.run.nhanVat,it).qty)return 'khong_tick';
    const next={...data.data()},marks={...next.saleMarks};
    if(qty)marks[id]=qty;
    else delete marks[id];
    if(Object.keys(marks).length)next.saleMarks=marks;
    else delete next.saleMarks;
    data.setData(Object.keys(next).length?next:undefined);
    return 'khong_tick';
  });
  // The engine runs this after each action, on a draft before it commits.
  // Decrease marks when items leave the bag. A layout switch doesn't
  // consume inventory, so its marks simply wait while a copy is equipped.
  handle.patch('core/character/item_lock','pruneItemLocks',base=>function(run,content,...args){
    const out=base.call(this,run,content,...args);
    if(live&&run?.modData?.[ID]?.saleMarks)safe('dọn dấu bán',()=>{
      const data=run.modData[ID],marks=data.saleMarks;
      const current=run.nhanVat.tuiDo,before=tt.state().run?.nhanVat?.tuiDo??{};
      for(const [id,qty] of Object.entries(marks)){
        const have=current[id]??0,lost=Math.max(0,(before[id]??0)-have);
        const left=Math.min(qty-lost,have);
        if(!Number.isSafeInteger(left)||left<=0||!content.items.has(id))delete marks[id];
        else if(left!==qty)marks[id]=left;
      }
      if(!Object.keys(marks).length)delete data.saleMarks;
    });
    return out;
  });
}
function qiSaleShop(view){
  return !!view&&view.currency==='linh_thach'&&!view.offering&&!view.treasury&&Array.isArray(view.sells);
}
// Use the same quote engine and inventory order as Quick Sell. Its "hold"
// is relative to *available* copies after equipment and layout reserves.
function qiSalePlan(ctx,limits){
  const L=tt.core.index,run=ctx.run,nv=run.nhanVat,view=L.viewShop(ctx);
  if(!qiSaleShop(view)||view.encounterId!==run.active?.id||!view.buys)return;
  const listing=new Map(view.sells.map(row=>[row.itemId,row]));
  const marks=qiSaleMarks(run),rows=[],allowed=new Map(),kinds=new Set();
  const hold={...nv.tuiDo};
  for(const [id,marked] of Object.entries(marks)){
    const it=ctx.content.items.get(id),entry=listing.get(id);
    if(!it||!Number.isSafeInteger(marked)||marked<1||!(nv.tuiDo[id]>0))continue;
    const stock=qiSaleStock(nv,it);
    const max=Math.min(marked,stock.qty);
    const requested=Math.min(max,Math.max(0,limits.get(id)??max));
    const room=L.glutRoom?.(ctx,it)??Infinity;
    const reason=stock.reason||entry?.lockedReason||(!entry?'Tiệm không thu mua':room<=0?'Thị trường đã bão hòa':'');
    const qty=reason?0:Math.min(requested,room,entry.count);
    rows.push({id,it,marked,max,requested,reason,qty:0,total:0});
    if(!Number.isSafeInteger(qty)||qty<=0)continue;
    allowed.set(id,qty);
    kinds.add(it.loai);
    hold[id]=stock.qty-qty;
  }
  const opts={kinds:[...kinds],minGrade:1,maxGrade:L.gradeTop?.()??7,keepEach:0,
    trade:'all',hold,sellHigh:[...allowed.keys()]};
  const quote=L.previewBulkSell(ctx,opts);
  const lines=new Map();
  let qty=0,total=0,precious=false;
  for(const line of quote.lines){
    if(!line.qty)continue;
    const id=line.itemId;
    if(!allowed.has(id)||lines.has(id)||!Number.isSafeInteger(line.qty)||line.qty<1||
       line.qty>allowed.get(id)||!(line.total>0)||!Number.isFinite(line.total))return;
    lines.set(id,line);
    qty+=line.qty;
    total+=line.total;
    if(id.endsWith('~top'))precious=true;
  }
  if(qty!==quote.totalQty||total!==quote.totalPrice)return;
  for(const row of rows){
    const line=lines.get(row.id);
    if(line){row.qty=line.qty;row.total=line.total}
    if(!row.qty&&!row.reason)row.reason=!row.requested?'Đã bỏ qua':view.funds!=null?'Vượt vốn hoặc hạn mức của tiệm':'Tiệm không thu mua';
  }
  const stamp=JSON.stringify([run.active.id,run.active.slot,view.funds,
    rows.map(r=>[r.id,r.marked,r.requested,r.qty,r.total,r.reason])]);
  return {rows,qty,total,opts,stamp,lines,funds:view.funds,precious:precious||quote.hasHighGrade};
}
function qiSubmitSale(plan,limits){
  if(!plan?.qty||!live)return {error:'Chưa chọn vật phẩm nào.'};
  const L=tt.core.index;
  let result;
  const failed='Tiệm vừa đổi giá hoặc số lượng thu mua. Hãy kiểm tra lại trước khi bán.';
  tt.game.actKinhMach(ctx=>{
    const next=qiSalePlan(ctx,limits);
    if(!next||!next.qty||next.stamp!==plan.stamp)return failed;
    const nv=ctx.run.nhanVat,bag={...nv.tuiDo},wallet=nv.linhThach;
    const error=L.shopSellBulk(ctx,next.opts);
    if(error)return error;
    // A partially funded or saturated merchant can buy less than quoted.
    // Returning a reason aborts the draft if a different stack was touched.
    let sold=0;
    for(const [id,n] of Object.entries(bag)){
      const delta=n-(nv.tuiDo[id]||0);
      if(!delta)continue;
      if(delta<0||delta>(next.lines.get(id)?.qty??0))return failed;
      sold+=delta;
    }
    const paid=nv.linhThach-wallet;
    if(!sold||paid<=0)return 'Không bán được hàng tại tiệm này.';
    result={sold,paid};
  });
  const state=tt.state();
  if(!result||state.error)return {error:state.error||failed};
  return result;
}
function qiSaleBadge(cell,n){
  let tag=cell.querySelector(':scope > .qi-sale-tag');
  if(!n){
    if(tag)tag.remove();
    if(cell.hasAttribute('data-qi-sale'))delete cell.dataset.qiSale;
    return;
  }
  if(!tag){
    tag=document.createElement('span');
    tag.className='qi-sale-tag';
    tag.setAttribute('role','img');
    cell.appendChild(tag);
  }
  if(cell.dataset.qiSale!==String(n))cell.dataset.qiSale=String(n);
  const label='Đã đánh dấu bán ×'+n;
  if(tag.getAttribute('aria-label')!==label)tag.setAttribute('aria-label',label);
}
// A stack is unused only when that exact quality is unassigned everywhere.
// The live grid supersedes its last saved snapshot. Plans still count when
// the piece is in a storehouse and is missing from the character's bag.
function qiUsedStacks(nv){
  const used=new Set(Object.values(nv.trangBi||{})), km=nv.kinhMach;
  if(nv.natal?.item)used.add(nv.natal.item);
  const take=pieces=>{for(const p of pieces||[])if(p?.item)used.add(p.item)};
  take(km?.manh);
  km?.loadouts?.forEach((set,i)=>{if(i!==(km.activeLoadout??0))take(set?.pieces)});
  return used;
}
function qiUnusedGroup(it){
  return it?.loai==='cong_phap'?1:it?.loai==='phap_khi'||it?.loai==='dung_cu'?2:0;
}
function qiUnusedView(nv,mode,change){
  const used=qiUsedStacks(nv);
  return {mode,change,match:it=>!!(qiUnusedGroup(it)&mode)&&!!it.id&&!used.has(it.id)};
}
const qiUnusedEmpty='Không có đồ chưa dùng phù hợp. Hãy đổi hoặc xóa bộ lọc.';
const qiUnusedOptions=[{value:1,label:'Công pháp'},{value:2,label:'Công cụ'}];
function qiUnusedPicker(view){
  const h=tt.React.createElement;
  return h('div',{className:'qi-unused-options',role:'group','aria-label':'Chưa dùng'},
    h('span',null,'Chưa dùng'),...qiUnusedOptions.map(o=>h('button',{key:o.value,type:'button',
      className:'qi-sale-btn','aria-pressed':!!(view.mode&o.value),
      onClick:()=>view.change(view.mode^o.value)},o.label)));
}
// Older grids contain the item cells directly. On 0.3.6 the native
// Gradual component draws them in batches via a render callback.
function qiPouchBatch(grid){
  const Gradual=tt.src?.['hud/ui/hooks/useGradualCount']?.Gradual;
  return tt.React.Children.toArray(grid.props.children).find(el=>
    typeof el?.props?.children==='function'&&Number.isSafeInteger(el.props.total)&&
    el.props.total>=0&&(!Gradual||el.type===Gradual));
}
function qiUnusedGrid(grid,view){
  if(!view?.mode)return grid;
  const R=tt.React,batch=qiPouchBatch(grid);
  const filter=(cells,complete)=>{
    const items=[];
    // Keep original keys, events and slot numbers, including ring slots.
    R.Children.forEach(cells,cell=>{if(view.match(cell?.props?.it))items.push(cell)});
    if(items.length||!complete)return items;
    return R.createElement('div',{className:'bnv-loc-rong hud-phu'},qiUnusedEmpty);
  };
  if(batch){
    const {children:render,total}=batch.props;
    return R.cloneElement(grid,{children:R.cloneElement(batch,{
      children:count=>filter(render(count),count>=total)
    })});
  }
  return R.cloneElement(grid,{children:filter(grid.props.children,true)});
}
let qiNativeUnused=false;
function qiUnusedBar(row,view,source){
  if(!qiNativeUnused||!view)return row;
  const R=tt.React,kids=row.props.children;
  if(!Array.isArray(kids))return row;
  return R.cloneElement(row,{children:kids.map(el=>{
    const p=el?.props;
    if(!p?.value||!Array.isArray(p.items)||!Array.isArray(p.kinds))return el;
    // Keep the user's normal filter options available even at zero matches.
    const all=source||p.items;
    return R.cloneElement(el,{items:all,kinds:source?tt.core.index.kindsPresent(all):p.kinds,qiUnused:view});
  })});
}
function qiSetupUnusedBar(handle){
  const path='hud/ui/ItemFilterBar',R=tt.React,L=tt.core.index;
  const Filter=tt.src['hud/ui/FilterButton']?.FilterButton;
  if(!Filter||!L.matchItemFilter||!L.kindsPresent||
     !handle.patchable(path).some(f=>f.path===path&&f.names?.includes('ItemFilterBar')))return;
  handle.patch(path,'ItemFilterBar',base=>function(props){
    const tree=base.apply(this,arguments),v=props.qiUnused;
    if(!live||!v||!tree)return tree;
    return safe('chọn vật phẩm chưa dùng',()=>{
      const kids=tree.props.children;
      const old=kids.find(x=>Array.isArray(x?.props?.groups));
      const group={key:'qi-unused',label:'Chưa dùng',options:qiUnusedOptions,
        value:qiUnusedOptions.filter(x=>v.mode&x.value).map(x=>x.value),
        onChange:values=>v.change(values.reduce((m,i)=>m|i,0))};
      const count=props.items.filter(it=>(!v.mode||v.match(it))&&L.matchItemFilter(it,props.value)).length;
      const picker={groups:[group,...(old?.props.groups||[])],
        result:count+(count===1?' món phù hợp':' món phù hợp'),
        onClear:()=>{v.change(0);old?.props.onClear?.()}};
      if(old)return R.cloneElement(tree,{children:kids.map(x=>x===old?R.cloneElement(old,picker):x)});
      // Sparse inventories can lack a native Filters button altogether.
      return R.cloneElement(tree,{children:[...kids,R.createElement(Filter,{...picker,key:'qi-unused'})]});
    },tree);
  });
  qiNativeUnused=true;
}
// QuickMove buttons close over the full unfiltered stock. Retain the
// native subset (locks, merge, search, reserves) and intersect with ours.
function qiLimitQuickMove(el,visible){
  const R=tt.React;
  if(!R.isValidElement(el))return el;
  if(Array.isArray(el.props.ids))return R.cloneElement(el,{ids:el.props.ids.filter(id=>visible.has(id))});
  if(el.type===R.Fragment)return R.cloneElement(el,{children:R.Children.map(el.props.children,
    child=>qiLimitQuickMove(child,visible))});
  return el;
}
function qiUnusedTab(tab,v){
  if(tab.custom||!Array.isArray(tab.entries))return tab;
  let next=tab;
  if(v.mode){
    const entries=tab.entries.filter(e=>v.match(e.item));
    const ids=new Set(entries.map(e=>e.key));
    next={...tab,entries,empty:qiUnusedEmpty};
    if(tab.footerStart)next.footerStart=filter=>qiLimitQuickMove(tab.footerStart(filter,ids),ids);
  }
  if(qiNativeUnused)return next;
  const R=tt.React,header=tab.header;
  return {...next,header:filter=>R.createElement(R.Fragment,null,
    typeof header==='function'?header(filter):header,qiUnusedPicker(v))};
}
function qiSetupUnusedStorage(handle){
  const path='hud/ui/TradeModal',R=tt.React;
  handle.patch(path,'TradeModal',base=>function(props,...args){
    const [selected,set]=R.useState({});
    // A saved shop can render before ready(), when state() is unavailable.
    const tabs=props.tabs;
    if(!live||!tabs?.some(t=>t.key==='kho')||!tabs.some(t=>t.key==='tui'))
      return base.call(this,props,...args);
    const nv=tt.state()?.run?.nhanVat;
    if(!nv)
      return base.call(this,props,...args);
    const view=key=>qiUnusedView(nv,selected[key]||0,mode=>set(prev=>({...prev,[key]:mode})));
    // Reduce the actual tab entries before the native component resolves
    // selection. A hidden item then has neither a detail action nor Enter.
    const input=safe('đồ chưa dùng trong kho',()=>({...props,tabs:tabs.map(t=>qiUnusedTab(t,view(t.key)))}),props);
    const tree=base.call(this,input,...args);
    if(!tree||!qiNativeUnused||input===props)return tree;
    return safe('lọc đồ chưa dùng trong kho',()=>{
      const body=tree.props.children,rows=body?.props?.children;
      if(!Array.isArray(rows))return tree;
      const key=rows.find(x=>x?.props?.items?.some?.(t=>t.key==='kho'))?.props.value;
      const tab=tabs.find(t=>t.key===key);
      if(!tab||tab.custom)return tree;
      const updated=rows.map(el=>el?.props?.className==='ui-trade-filters'?
        qiUnusedBar(el,view(key),tab.entries.map(e=>e.item)):el);
      return R.cloneElement(tree,{},R.cloneElement(body,{children:updated}));
    },tree);
  });
}

function qiSaleUI(handle){
  const R=tt.React,h=R.createElement,clone=R.cloneElement,L=tt.core.index;
  const Modal=tt.src['hud/ui/Modal'].Modal,Icon=tt.src['hud/ui/ItemIcon'].ItemIcon;
  const itemPanel='hud/screens/character/ItemInfo',character='hud/screens/character/CharacterPanel',trade='hud/ui/TradeModal';
  const num=n=>n.toLocaleString('vi-VN');
  const button=(name,label,click,disabled=false,extra={})=>h('button',{
    type:'button',className:'qi-sale-btn '+name,disabled,onClick:e=>{e.stopPropagation();click()},...extra
  },label);
  const state=()=>tt.state().run;
  const marks=()=>qiSaleMarks(state());
  const classes=(el,cls)=>el?.props?.className?.split?.(' ').includes(cls);
  const glyph=()=>h('span',{className:'qi-sale-symbol','aria-hidden':true});
  const toggle=(it,value)=>safe('đánh dấu cả chồng',()=>qiMarkSale(it.id,value),false);
  function MarkItem({it}){
    const [error,setError]=R.useState('');
    const pass=qiSaleStock(state().nhanVat,it),n=marks()[it.id]||0;
    if(!n&&pass.reason==='Không thể bán hàng loạt')return null;
    const set=qty=>setError(toggle(it,qty)?'':'Không thể cập nhật dấu bán.');
    return h('div',{className:'qi-mark-card'},
      button('qi-mark-item',h(R.Fragment,null,glyph(),n?'Bỏ dấu':'Đánh dấu bán'),
        ()=>set(n?0:pass.qty),!n&&!pass.qty,{'aria-pressed':!!n}),
      n&&pass.qty?h('div',{className:'qi-sale-step'},
        button('', '−',()=>set(Math.min(n-1,pass.qty)),n<=1,{'aria-label':'Bớt một vật phẩm khỏi danh sách bán'}),
        h('b',null,n>pass.qty?'Có thể bán '+pass.qty:n+' / '+pass.qty),
        button('', '+',()=>set(n+1),n>=pass.qty,{'aria-label':'Đánh dấu bán thêm một vật phẩm'})):
        h('small',null,pass.reason||(pass.qty>1?'Có thể bán cả '+pass.qty:'Có thể bán 1')),
      error&&h('small',{role:'alert'},error));
  }
  function Pouch({grid}){
    const [edit,mode]=R.useState(false),[msg,note]=R.useState('');
    const clearing=classes(grid,'dang-don'),drag=classes(grid,'nhan-tha');
    R.useEffect(()=>{if(clearing||drag)mode(false)},[clearing,drag]);
    if(clearing||drag)return grid;
    const count=Object.keys(marks()).length;
    const tool=h('div',{className:'qi-mark-toolbar'},
      button('qi-mark-mode',h(R.Fragment,null,glyph(),edit?'Xong':'Đánh dấu bán'),
        ()=>{mode(!edit);note('')},false,{'aria-pressed':edit}),
      h('span',{'aria-live':'polite'},edit?(msg||'Chạm vào ô để đánh dấu hoặc bỏ dấu.'):count?'Đã đánh dấu '+count+' ô':'Bán cùng lúc tại cửa hàng'));
    const next=edit?clone(grid,{
      className:grid.props.className+' qi-marking',
      onPointerDownCapture:e=>e.stopPropagation(),
      onClickCapture:e=>{
        e.stopPropagation();
        e.preventDefault();
        const cell=e.target.closest('[data-tui]');
        if(!cell||cell.classList.contains('trong'))return;
        const nv=state().nhanVat;
        const id=L.bayTui(nv,tt.content)[Number(cell.dataset.tui)],it=tt.content.items.get(id);
        if(!it||!cell.classList.contains('qi-id-'+encodeURIComponent(id)))return;
        const n=marks()[id]?0:qiSaleStock(nv,it).qty;
        if(!n&&!marks()[id]){note(qiSaleStock(nv,it).reason);return}
        note(toggle(it,n)?(n?'Đã đánh dấu '+it.ten+' ×'+n:'Đã bỏ dấu '+it.ten):'Không thể cập nhật dấu bán.');
      }
    }):grid;
    return h(R.Fragment,null,tool,next);
  }
  // Keep the native sort/filter and drag handlers intact outside mark mode.
  function findPouch(el,view){
    if(Array.isArray(el)){
      // Discard keeps a separate selection. Never hide marked stacks
      // behind a changed filter before the player reviews the discard.
      const grid=el.find(x=>classes(x,'bnv-tui')&&classes(x,'dang-don'));
      if(grid){
        // The native Clear selection action is enabled even when a marked
        // slot is still outside the first batch. Keep the old direct check.
        const bar=el.find(x=>classes(x,'bnv-don'));
        if(bar?.props.children?.[1]?.props?.disabled===false||
           R.Children.toArray(grid.props.children).some(x=>classes(x,'danh-dau')))
          view={...view,discardMarked:true};
      }
      const row=el.map(x=>findPouch(x,view));
      return row.some((v,i)=>v!==el[i])?row:el;
    }
    if(!R.isValidElement(el))return el;
    if(classes(el,'bnv-loc-tui'))return view?.discardMarked?
      clone(el,{},h('span',{className:'hud-phu'},'Bỏ chọn các món để đổi bộ lọc.')):qiUnusedBar(el,view);
    if(classes(el,'bnv-tui')){
      const pouch=h(Pouch,{key:'qi-pouch',grid:qiUnusedGrid(el,view)});
      if(qiNativeUnused||!view||view.discardMarked)return pouch;
      return h(R.Fragment,{key:'qi-legacy-pouch'},qiUnusedPicker(view),pouch);
    }
    const props=el.props;
    if(props.pieces?.bag){
      return clone(el,{pieces:{...props.pieces,bag:findPouch(props.pieces.bag,view)},original:findPouch(props.original,view)});
    }
    if(!props.children||classes(el,'bnv-trai')||classes(el,'bnv-giua'))return el;
    const children=findPouch(props.children,view);
    return children===props.children?el:clone(el,{children});
  }
  function Review({onClose,onSold}){
    const [limits,change]=R.useState(()=>new Map()),[error,show]=R.useState('');
    const busy=R.useRef(false);
    const plan=safe('báo giá đồ đánh dấu',()=>tt.game.read(ctx=>qiSalePlan(ctx,limits)));
    const update=(id,n)=>{const cut=new Map(limits);cut.set(id,n);change(cut);show('')};
    const submit=()=>{
      if(!plan?.qty||busy.current)return;
      busy.current=true;
      const res=safe('bán đồ đánh dấu',()=>qiSubmitSale(plan,limits),{error:'Chưa thể bán. Hãy kiểm tra túi đồ.'});
      if(res.error){busy.current=false;show(res.error);return}
      onSold(res);
    };
    const footer=h('div',{className:'qi-sale-actions'},
      button('qi-sale-cancel','Hủy',onClose),
      button('qi-sale-confirm',plan?.qty?'Bán '+num(plan.qty)+' lấy ≈ '+num(plan.total):'Không có gì để bán',submit,!plan?.qty));
    const line=row=>{
      const {id,it,qty,total,requested,max,marked,reason}=row;
      const name=it.ten;
      return h('div',{key:id,className:'qi-sale-row'+(!qty?' qi-held':''),'data-item':id},
        h('div',{className:'qi-sale-name'},
          h(Icon,{it,size:30}),
          h('div',null,h('b',null,name),
            h('small',null,reason||((qty<marked?qty+'/'+marked+' · ':'')+num(total)+' linh thạch')))),
        max>0&&(!reason||reason==='Đã bỏ qua'||reason==='Vượt vốn hoặc hạn mức của tiệm')?
          h('div',{className:'qi-sale-step'},
            button('qi-sale-minus','−',()=>update(id,Math.max(0,(qty||requested)-1)),!requested,{'aria-label':'Bán bớt một '+name}),
            button('qi-sale-count',qty||'0',()=>update(id,requested?0:max),false,{'aria-label':(requested?'Bỏ qua ':'Chọn bán ')+name}),
            button('qi-sale-plus','+',()=>update(id,requested+1),requested>=max,{'aria-label':'Bán thêm một '+name})):
          h('span',{className:'hud-phu'},'×'+marked));
    };
    return h(Modal,{title:'Bán đồ đã đánh dấu',className:'qi-sale-dialog',onClose,footer,fit:true,
      subtitle:plan?.funds!=null?'Vốn tiệm · '+num(plan.funds)+' linh thạch':undefined},
      error&&h('p',{className:'chu-do',role:'alert'},error),
      !plan?h('p',null,'Không thể bán tại tiệm này.'):h(R.Fragment,null,
        h('p',{className:'qi-sale-intro'},'Chạm vào số lượng để bỏ qua cả ô. Đồ chưa bán vẫn được đánh dấu.'),
        plan.precious&&h('p',{className:'qi-sale-warn'},'Có vật phẩm quý. Sau khi bán, có thể không mua lại được hết.'),
        ...plan.rows.map(line),
        h('small',{className:'qi-sale-estimate'},'Khi thị trường gần bão hòa, giá và số lượng thu mua có thể giảm.')));
  }
  function SaleShop({input,Base}){
    const [open,review]=R.useState(false),[result,report]=R.useState('');
    // A restored shop can mount before ready. Keep the native trade hooks
    // on the same component and refresh the labels when the mod is ready.
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    if(!ready)return h(Base,input);
    const count=Object.keys(marks()).length;
    const done=({sold,paid})=>{
      review(false);
      report('Đã bán '+num(sold)+' · +'+num(paid)+' linh thạch');
    };
    const tabs=input.tabs.map(tab=>{
      if(tab.key!=='sell')return tab;
      return {...tab,header:filter=>{
        const original=typeof tab.header==='function'?tab.header(filter):tab.header;
        const ctl=button('qi-sell-marked',h(R.Fragment,null,glyph(),'Bán đồ đã đánh dấu'+(count?' ('+count+')':'')),
          ()=>{report('');review(true)},!count);
        return h(R.Fragment,null,classes(original,'ui-shop-facts')?clone(original,{},original.props.children,ctl):
          h('div',{className:'ui-shop-facts'},original,ctl),
          result&&h('div',{className:'qi-sale-receipt',role:'status'},result));
      }};
    });
    return h(R.Fragment,null,h(Base,{...input,tabs}),open&&h(Review,{onClose:()=>review(false),onSold:done}));
  }
  qiRegisterMarks(handle);
  handle.patch(itemPanel,'KhungVat',base=>function(props,...rest){
    const next=safe('nút đánh dấu trong túi',()=>{
      const it=props?.children?.props?.it;
      if(!live||!it||!props.footer||props.className!=='bnv-vat-modal'||props.children.props.p)return props;
      return {...props,footer:h(R.Fragment,null,h(MarkItem,{it,key:it.id}),props.footer)};
    },props);
    return base.call(this,next,...rest);
  });
  handle.patch(character,'BangNhanVat',base=>function(...args){
    const panel=base.apply(this,args);
    const [mode,change]=R.useState(0);
    return live&&panel?safe('đánh dấu trong túi',()=>findPouch(panel,
      qiUnusedView(state().nhanVat,mode,change)),panel):panel;
  });
  handle.patch(trade,'TradeModal',base=>function(props,...args){
    const view=props.notice?.props?.view;
    if(!qiSaleShop(view)||!view.buys||!props.tabs?.some(tab=>tab.key==='sell'))
      return base.call(this,props,...args);
    return h(SaleShop,{input:props,Base:base,key:view.encounterId});
  });
}

// Loadouts are plans and can contain sold items. Actual equipped copies
// remain in tuiDo. Match variants by base ID, regardless of quality.
const qiBase=id=>id.split('~',1)[0];
function qiHoldings(run){
  const found=new Map(),nv=run?.nhanVat;
  function add(id,where){
    if(typeof id!=='string')return;
    const key=qiBase(id);
    if(!found.has(key))found.set(key,new Set());
    found.get(key).add(where);
  }
  function stock(bag,where){
    for(const [id,count] of Object.entries(bag||{}))if(count>0)add(id,where);
  }
  if(nv){
    for(const [id,count] of Object.entries(nv.tuiDo||{})){
      if(!(count>0))continue;
      const nums=qiLayoutNumbers(nv,id);
      add(id,nums.length?qiLayoutText(nums):'Trong túi hoặc đang trang bị');
    }
    add(nv.natal?.item,'Bản mệnh pháp bảo');
    stock(run.tongMon?.storage,'Tĩnh thất tông môn');
    safe('đồ cất ở nhà',()=>read((ctx,L)=>{
      for(const slot of L.dongPhuCua(ctx))stock(L.dongPhuTai(ctx,slot)?.kho,'Kho nhà');
    }));
  }
  return found;
}
function qiCarried(nv,id){
  const total=nv?.tuiDo?.[id]||0;
  if(total<2||tt.content.items.get(qiBase(id))?.loai!=='cong_phap')return;
  const equipped=nv.kinhMach?.manh?.filter(p=>p.item===id).length||0;
  if(equipped>=total)return;
  return {total,equipped,text:equipped?'Đã có '+total+' · Đang trang bị '+equipped+' · Còn dư '+(total-equipped):'Đã có '+total+' · Trong túi '+total};
}
function qiCountCopies(cell,id){
  const count=id&&cell.hasAttribute('data-tui')&&qiCarried(tt.state().run?.nhanVat,id);
  let num=cell.querySelector(':scope>.qi-copy-total');
  if(!count?.equipped){
    num?.remove();
    if(cell.hasAttribute('data-qi-copies'))delete cell.dataset.qiCopies;
    return;
  }
  if(!num){
    num=document.createElement('span');num.className='bnv-sl qi-copy-total';cell.appendChild(num);
  }
  if(num.textContent!==String(count.total))num.textContent=String(count.total);
  if(num.title!==count.text){num.title=count.text;num.setAttribute('aria-label',count.text)}
  if(!cell.hasAttribute('data-qi-copies'))cell.dataset.qiCopies='';
}

function qiOwnedMark(cell,where){
  let mark=cell.querySelector(':scope > .qi-owned');
  if(!where){
    mark?.remove();
    if(cell.hasAttribute('data-qi-owned'))delete cell.dataset.qiOwned;
    return;
  }
  if(!mark){
    mark=document.createElement('span');
    mark.className='qi-owned';
    mark.setAttribute('role','img');
    cell.appendChild(mark);
  }
  const label='Đã có · '+[...where].join(', ');
  if(mark.title!==label){
    mark.title=label;
    mark.setAttribute('aria-label',label);
  }
  if(!cell.hasAttribute('data-qi-owned'))cell.dataset.qiOwned='';
}
function decorateItems() {
  let holdings;
  const marks=qiSaleMarks(tt.state().run);
  const cells=document.querySelectorAll(badgeTargets);
  if(!cells.length) return;
  const {list,tags}=pouchView();
  const masks=new Map();
  const track=targets(tt.state().run)?.entries.size;
  for(const cell of cells) {
    let id;
    const named=cell.matches('b.ten-vat,.qi-drop');
    if(named) {
      if(track)id=lookupName(cell.textContent);
    } else if(cell.matches('.qi-item')) {
      const token=Array.from(cell.classList).find(n=>n.startsWith('qi-id-'));
      if(token) id=decodeURIComponent(token.slice(6));
    } else if(cell.hasAttribute('data-tui')) id=list[Number(cell.dataset.tui)];
    // A card can have both a standalone icon and a labelled title (e.g.
    // Plant Spirit Herb). The title carries tracking, the icon carries
    // brewing. Keep the icon ID even if this herb isn't tracked.
    const small=cell.matches('.qi-small');
    if(cell.matches('.trong,.ui-item-option>.bnv-pham') ||
       (small && (cell.closest('.bnv-o,.ui-item-name,.ui-item-option,.km-manh') ||
         cell.parentElement.querySelector(':scope>.bnv-pham.qi-item')))) id=null;
    const tagOnTitle=small && cell.closest('.ui-card-media')?.parentElement?.querySelector('.ui-card-title .bnv-pham.qi-item');
    if(cell.hasAttribute('data-tui')||cell.hasAttribute('data-qi-copies'))qiCountCopies(cell,id);
    const use=id && !tagOnTitle && safe('nhu cầu của ngự linh',()=>tags.get(id));
    applyBadge(cell,(!named||use?.craft)?use:null);
    if(cell.matches('.bnv-o,.bnv-tt-anh')||cell.hasAttribute('data-qi-sale')){
      const show=id&&marks[id]>0&&(cell.hasAttribute('data-tui')||cell.closest('.qi-gm-grid,.ui-trade:has(.qi-sell-marked)'));
      qiSaleBadge(cell,show?marks[id]:0);
    }
    // One match per item per pass, independent of tracking and pet ownership.
    const tile=id && !named && cell.matches('.bnv-o,.bnv-tt-anh,.qi-vessel-icon,[data-tui]');
    // The pouch already subtracts active copies and dims other layouts.
    // Keep ownership checks in shops and cards, never on pouch slots.
    const showOwned=tile&&!cell.hasAttribute('data-tui');
    if(showOwned||cell.hasAttribute('data-qi-owned')){
      let where;
      if(showOwned){
        const key=qiBase(id),kind=tt.content.items.get(key)?.loai;
        if(kind==='cong_phap'||kind==='phap_khi'){
          holdings??=qiHoldings(tt.state().run);
          where=holdings.get(key);
        }
      }
      qiOwnedMark(cell,where);
    }
    if(tile && !masks.has(id))masks.set(id,safe('biểu tượng ủ chế',()=>qiVesselMask(id),0));
    qiMarkVessels(cell,tile?masks.get(id):0);
  }
}
// The map status card already uses these bars on both wide and narrow screens.
// Keep the readout outside save data and attach it only to the normal map HUD.
const trialCard = '.hud-trang-thai';
const trialNumber=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1,useGrouping:false});
const trialViews=new WeakMap();
function trialDuration(years) {
  // Use the same thresholds as the Seclusion panel, with shorter units.
  if (!(years>0 && Number.isFinite(years))) return '';
  const days=Math.round(360*years), months=Math.round(12*years);
  if (days<30) return Math.max(1,days)+' ngày';
  if (months<12) return months+' tháng';
  return trialNumber.format(years)+' năm';
}
function trialView(ctx,lib) {
  const {run}=ctx, nv=run.nhanVat;
  if (!nv || run.realmTrip) return;
  const rules=tt.core['progress/lich_luyen'] || {};
  const get=lib.lichLuyen ?? rules.lichLuyen;
  const max=lib.lichLuyenToiDa ?? rules.lichLuyenToiDa;
  const raw=get ? get(nv) : (nv.lichLuyen ?? lib.LICH_LUYEN_DAU ?? rules.LICH_LUYEN_DAU);
  const cap=max ? max(nv.canhGioi) : (lib.LICH_LUYEN_TOI_DA ?? rules.LICH_LUYEN_TOI_DA)?.[nv.canhGioi];
  if (!Number.isFinite(raw) || !Number.isFinite(cap) || cap<=0) return;
  const amount=Math.min(cap,Math.max(0,raw));
  const count=amount>0 && amount<0.05 ? '<0,1' :
    amount<cap && amount>cap-0.05 ? '>'+rounded(cap-0.1,1) : trialNumber.format(amount);
  const slow=lib.HE_SO_NGUNG_TRE_BE_QUAN ?? rules.HE_SO_NGUNG_TRE_BE_QUAN;
  const penalty=Number.isFinite(slow) ? ' giảm còn '+rounded(slow*100,1)+'%' : ' chậm lại';
  const years=amount>0 ? safe('thời gian lịch luyện',()=>{
    const remain=lib.namLichLuyenCon ?? rules.namLichLuyenCon;
    if (!remain || !lib.tocDoTuLuyen) return;
    const site=tt.game.cultivationAtLocation ? tt.game.cultivationAtLocation() : lib.chuanBiBeQuan?.(ctx,{});
    if (site?.chan || !(site?.tuViNam>0)) return;
    const speed=lib.tocDoTuLuyen(nv,ctx.content);
    const base=lib.TU_VI_MOI_NAM*speed;
    if (base>0) return remain(nv,speed,site.tuViNam/base);
  }) : 0;
  const time=trialDuration(years);
  const lead=time ? 'Tại đây có thể bế quan với tốc độ tối đa trong khoảng '+time+'. ' : '';
  const detail=lead+'Khi cạn lịch luyện, tốc độ tu luyện lúc bế quan'+penalty+'. Đi đây đó hoặc thắng trận để tích lũy lịch luyện.';
  return {amount,cap,count,detail,clock:amount===0?'Cạn':time};
}
function updateTrials() {
  const card=document.querySelector(trialCard);
  if (!card) return;
  let row=card.querySelector(':scope > .qi-trials');
  const bars=card.querySelectorAll(':scope > .hud-thanh:not(.qi-trials)');
  const anchor=bars[bars.length-1];
  // Bottleneck adds a native bar before Vitality. Keep Trials below Longevity.
  const nativeTrials=Array.from(bars).some(bar=>
    /^(?:Trials|Lịch luyện|历练|歷練)$/i.test((bar.firstElementChild?.textContent || '').trim()));
  if (bars.length<3 || nativeTrials || card.hasAttribute('data-hud-cover')) { row?.remove(); return; }
  const run=tt.state().run;
  if (!run || run.ketThuc || run.realmTrip) { row?.remove(); return; }
  if (!trialViews.has(run)) trialViews.set(run,read(trialView));
  const v=trialViews.get(run);
  if (!v) { row?.remove(); return; }
  if (!row) {
    row=document.createElement('div');
    row.className='hud-thanh qi-trials';
    row.tabIndex=0;
    row.setAttribute('role','button');
    row.setAttribute('aria-expanded','false');
    row.addEventListener('click',fold);
    row.addEventListener('keydown',fold);
    const label=document.createElement('span'), track=document.createElement('div');
    label.textContent='Lịch luyện';
    track.className='vach';
    track.setAttribute('aria-hidden','true');
    const fill=document.createElement('div');
    fill.className='day';
    track.appendChild(fill);
    const value=document.createElement('span');
    value.className='hud-phu';
    row.append(label,track,value);
  }
  if (anchor.nextElementSibling!==row) anchor.after(row);
  const points=v.count+' / '+v.cap;
  const suffix=v.clock?' · '+v.clock:'';
  const text=(points.length+suffix.length>15 ? v.count+'/'+v.cap : points)+suffix;
  if (row.qiTrialView===v) return;
  row.qiTrialView=v;
  if (row.lastElementChild.textContent!==text) row.lastElementChild.textContent=text;
  row.querySelector('.day').style.width=(100*v.amount/v.cap)+'%';
  row.toggleAttribute('data-empty',v.amount===0);
  row.dataset.hint=v.detail;
  row.setAttribute('aria-label','Lịch luyện '+points+'. '+v.detail);
}

// Mirror the game's formatted balance in the name line, which stays visible
// when the player folds the card. Leave all of the game's own nodes in place.
let stoneIcon;
function updateStones() {
  const card=document.querySelector(trialCard);
  const heading=card?.querySelector(':scope > .hud-danh');
  if (!heading?.querySelector(':scope > .ten')) return;
  const source=card.querySelector(':scope > .hud-phu > .linh-thach');
  const original=source?.parentElement;
  let wallet=heading.querySelector(':scope > .qi-stones');
  const value=tt.state().run?.nhanVat?.linhThach;
  const balance=source?.querySelector('b')?.textContent?.trim() ||
    (Number.isFinite(value)?value.toLocaleString('vi-VN'):'');
  if (!balance) {
    wallet?.remove();
    heading.removeAttribute('data-qi-funds');
    original?.removeAttribute('data-qi-balance');
    return;
  }
  const icon=source?.querySelector('img');
  if (icon?.src) stoneIcon=icon.src;
  if (!wallet) {
    wallet=document.createElement('span');
    wallet.className='qi-stones linh-thach';
    wallet.setAttribute('role','img');
    wallet.appendChild(document.createElement('b'));
    heading.appendChild(wallet);
    heading.setAttribute('data-qi-funds','');
  }
  if (stoneIcon && wallet.querySelector('img')?.src!==stoneIcon) {
    const img=document.createElement('img');
    img.className='vat-anh';img.alt='';img.draggable=false;img.src=stoneIcon;
    img.onerror=()=>{img.hidden=true;wallet.setAttribute('data-no-icon','')};
    wallet.removeAttribute('data-no-icon');
    wallet.querySelector('img')?.remove();
    wallet.prepend(img);
  }
  const number=wallet.querySelector('b');
  if (number.textContent!==balance) {
    number.textContent=balance;
    wallet.setAttribute('aria-label',balance+' linh thạch');
  }
  // The original row also carries the wound tooltip. Hide only its money.
  if (original) original.dataset.qiBalance=original.childElementCount>1?'injury':'only';
}


let cached, prognosis;
function pouchView() {
  const run = tt.state().run;
  const nv = run?.nhanVat;
  if (cached && cached.run === run) return cached;
  const craft=live && safe('danh sách luyện chế',()=>forCrafts(targets(run)));
  const list = live && (nv?.familiars?.length || craft) ? tt.core.index.bayTui(nv,tt.content) : [];
  const pets = live && nv?.familiars?.length ? safe('đồ dùng cho ngự linh',()=>makePetIndex(tt,run,true),new Map()) : new Map();
  const tags=craft?{get(id){
    const pet=safe('nguyên liệu cho ngự linh',()=>pets.get(id)),detail=craft(id);
    if(!detail)return pet;
    return {tag:gear+(pet?' '+pet.tag:''),detail:[detail,pet?.detail].filter(Boolean).join('\n'),craft:true};
  }}:pets;
  return cached = {run,list,tags};
}
// The manifest describes the mod even when no script is running. The guide
// uses its own data, so it does not depend on line breaks or markup there.
const qiSummary='So sánh động phủ, lên kế hoạch sản xuất và quản lý ngân khố tông môn, gia tộc. Hỗ trợ luyện chế và chiến đấu.';
const qiFeatures=[
  ['Hội võ','Đất đai, trụ sở và kế thừa',
    'Khiêu chiến','Khi làm Gia Chủ hoặc Tông Chủ, ngươi có thể khiêu chiến gia tộc, tông môn hay yêu tộc tại mục Ngoại giao. Cũng có thể đến phủ đệ đối phương hoặc chạm Khiêu chiến cạnh tên chủ sản nghiệp để tranh sản nghiệp đó. Chọn sản nghiệp hoặc phủ đệ đủ điều kiện để xác định quyền lợi muốn giành. Có thể giao hữu không giới hạn kể cả khi đang chờ. Mỗi thế lực được tranh đấu một lần mỗi năm và phải chờ 5 năm mới được tranh đấu lại với cùng đối thủ.',
    'Phí bại trận','Tranh sản nghiệp mà thua, ngươi phải trả số linh thạch tương ứng 10 năm thu nhập dự kiến nếu ngươi quản lý nơi đó. Tranh quyền lập phủ mà thua, ngươi phải trả 10 năm chi phí duy trì tiêu chuẩn của thế lực mình. Chỉ làm tròn một lần sau khi tính tổng. Bên phòng thủ thắng sẽ nhận số linh thạch này. Thế lực độc lập giữ khoản thu trong quỹ dự trữ và trở nên phồn thịnh hơn. Giao hữu và Hội võ trong vùng đều miễn phí.',
    'Lãnh thổ','Danh sách hiển thị trụ sở, chi nhánh của đối thủ, tộc đình và doanh trại đã biết hoặc các thôn trấn thuộc vùng ảnh hưởng của tông môn. Chỉ gia tộc cai quản mới có thể trao quyền lập phủ. Mở Sổ thế lực trong trình đơn mod để xem sản nghiệp của mình, kết quả các trận trước và danh sách đối thủ.',
    'Đội hình','Quy mô tối đa do bên nhỏ hơn quyết định. Khi cần, cả hai bên cùng giảm số trận. Đội 3, 5 hoặc 7 người có tổng cộng 6, 15 hoặc 30 điểm tương ứng. Chi phí theo cảnh giới lần lượt là 1, 2, 3, 5 và 8 điểm. Đội trưởng chiếm một chỗ nhưng không tốn điểm. Mỗi người đấu một trận. Bên thắng nhiều trận hơn giành phần thưởng.',
    'Hội võ trong vùng','Khi đủ điều kiện, hãy mở mục Trước mắt tại trụ sở hoặc chi nhánh đã xây xong. Khiêu chiến thế lực ngang hoặc cao hơn ở gần trong cùng quốc gia để giành nguyên liệu quý. Tham dự sẽ dùng lượt tranh đấu trong năm. Gia tộc và tông môn phải chờ chung 5 năm mới được dự hội kế tiếp.',
    'Khảo sát sản nghiệp','Tại thôn trấn, chạm Sản nghiệp trong mục Trước mắt. So sánh những nơi vô chủ với các sản nghiệp thực sự được nhận, phải bỏ và mức thay đổi thu nhập hằng năm nếu lập hoặc dời phủ. Xây xong chi nhánh sẽ mở rộng phạm vi nhận sản nghiệp.',
    'Lập phủ','Thôn và nơi vô chủ vẫn theo quy tắc thông thường. Thắng gia tộc cai quản qua hội võ hoặc chiến tranh để giành quyền lập phủ trong 10 năm. Hãy đến nơi và lập hoặc dời phủ như thường lệ. Vẫn áp dụng chi phí, giới hạn chỗ và các điều kiện khác của trò chơi.',
    'Biên niên','Các cuộc tranh đấu và thay đổi lãnh thổ gần đây được ghi trong bản lưu này. Khi chuyển sinh, ngươi vẫn theo quy tắc thông thường của trò chơi.'],
  ['Sơn địa','Linh mạch quý và sơn trại độc lập',
    'Linh tuyền theo địa thế','Trên bản đồ gốc có tám nơi núi non hẻo lánh mang linh mạch quý, gồm năm nơi bậc IV và ba nơi bậc V. Sau khi ghé thăm, tìm dòng “Linh mạch quý” trên bản đồ. Vùng hoang dã lân cận cũng được hưởng một phần linh khí.',
    'Mây linh khí','Bật “Linh tuyền theo địa thế”, rồi bật “Linh khí” trong mục Lớp trên bản đồ. Màu lam càng đậm, linh khí càng dồi dào. Màu ngọc bích đánh dấu linh tuyền bậc V. Mây chỉ hiện trong phạm vi cảm nhận của ngươi. Đến tận nơi để xem chính xác bậc linh tuyền.',
    'Sơn trại','Tại núi có người trấn giữ, nhấn “Khiêu chiến” để gặp trại chủ. Ngươi có thể rời đi trước khi giao đấu. Cảnh giới trại chủ tùy theo bậc linh tuyền, từ Luyện Khí đến Hóa Thần. Chỉ trại chủ và vài hộ vệ ra trận.',
    'Chiếm đất','Thắng trận sẽ khiến sơn trại rời núi mười năm. Hãy lập động phủ hoặc khai tông trước khi họ trở lại. Địa hình, tông môn lân cận, kinh phí và cảnh giới vẫn ảnh hưởng đến việc chọn đất. Phủ đệ gia tộc phải nằm trong khu dân cư. Sơn trại không có đồng minh hay lãnh địa.',
    'Nơi đã có chủ','Động phủ, tông môn, người trấn giữ hoặc di tích vô chủ được ưu tiên. Ngươi vẫn có thể đi lại như thường. Hãy bật riêng “Linh tuyền theo địa thế” để hưởng lợi từ linh mạch.'],
  ['Lãnh địa','Động phủ riêng và linh tuyền',
    'Cấu hình → Mods → Quiet Insight','Bật tùy chọn muốn dùng rồi tải lại. “Mỗi cảnh giới thêm một động phủ” nâng giới hạn từ một ở Phàm Nhân lên sáu ở Hóa Thần. Mỗi động phủ riêng có thể mở rộng đến năm luống. Luống, cây đang trồng và sức chứa của trụ sở vẫn giữ nguyên.',
    'Xem bậc linh tuyền','Thôn có linh tuyền bậc I, trấn hoặc cửa ải bậc II, thành bậc III, đại thành bậc IV và kinh đô bậc V. Tông môn nhỏ, vừa và lớn lần lượt có bậc III, IV và V. Đất xung quanh hưởng linh tuyền mạnh nhất gần đó, cứ cách 24 đơn vị bản đồ thì giảm một bậc.',
    'Bậc linh tuyền và số sao','Bậc linh tuyền gắn với vùng đất. Số sao cho biết tốc độ tu luyện của ngươi sau khi tính địa thế và trận pháp. Tại động phủ và trụ sở, bậc I đến V cho hệ số linh khí tối thiểu lần lượt là ×0,70, ×0,85, ×1,00, ×1,25 và ×1,50. Nếu linh khí tại chỗ mạnh hơn thì giữ mức cao hơn.',
    'Trồng linh dược','“Linh dược trong động phủ lớn nhanh hơn” là tùy chọn riêng. Cây mới gieo lớn nhanh hơn 10% ở nơi bốn sao hoặc 25% ở nơi năm sao.'],
  ['Hậu cần','Hậu cần kho đồ',
    'Động phủ → Kho đồ → Hậu cần','Đặt mục tiêu rồi chọn “Hằng tháng” hoặc “Đặt ngay”. Nhấn vào tên để xem chi tiết. Đặt mức về 0 để xóa mục tiêu. Dùng mũi tên để đổi thứ tự ưu tiên. Mỗi nguyên liệu được so sánh tối đa sáu báo giá hợp lệ trên toàn bản đồ.',
    'Thanh toán cho thương nhân','Gia chủ được cấp hạn mức 1.000 linh thạch cho mỗi thành viên còn sống. Mục “Đã sử dụng” gồm tiền hàng đang giao và nợ gia tộc. Gia tộc trả cho thương nhân khi nhận hàng. Hãy vào mục Thanh toán ở bất kỳ động phủ hoặc phủ đệ nào để trả nợ gia tộc.'],
  ['Vật phẩm','Tìm công pháp và công cụ chưa dùng',
    'Túi đồ hoặc Kho đồ → Bộ lọc → Chưa dùng','Chọn Công pháp, Công cụ hoặc cả hai. Công cụ gồm cả pháp khí và dụng cụ luyện chế. Túi đồ tính cả các ô nhẫn. Nhấn “Xóa bộ lọc” để đặt lại.',
    'Thế nào là chưa dùng?','Bộ lọc ẩn trang bị, pháp bảo bản mệnh và mọi món trong bộ kinh mạch đang dùng hoặc đã lưu. Từng phẩm chất được xét riêng. Nếu một món đang dùng, cả chồng cùng phẩm chất sẽ ẩn đi. Đồ đã khóa vẫn giữ nguyên khóa.'],
  ['Bình cảnh','Nhắc về Đạo chướng',
    'Túi đồ → Dùng','Đọc cảnh báo trước khi dùng vật phẩm phá bình cảnh. Khi bật Tự động lưu, lần cuối ngươi xác nhận dùng thủ công sẽ có bản lưu “Trước khi dùng đan”. Phá bình cảnh trong Bế quan sẽ hỏi riêng.',
    'Cấu hình → Chung → Tự động lưu → Tìm các năm trước','Xem các bản lưu gần đây của kiếp này. Xuất những bản muốn giữ trước khi khôi phục.'],
  ['Tự động lưu','Lịch sử trên thiết bị',
    'Cấu hình → Chung → Tự động lưu','Giữ năm bản lưu gần nhất trên thiết bị này. Chọn khoảng cách giữa các lần lưu hoặc tắt tự động lưu. Mở Bế quan hay Đột phá còn tạo một bản riêng cho từng màn hình.',
    'Khôi phục hoặc xuất','Khi ngươi xác nhận, trò chơi sẽ sao lưu trước rồi thay thế tiến trình ở ô hiện tại. Xuất tệp .vkt để lưu ngoài trò chơi. Không áp dụng cho chế độ Tuyệt Mệnh.'],
  ['Bế quan','Quỹ trận nhãn',
    'Bế quan → Tự nạp thêm','Chọn thời gian. Khi nhập định, Quiet Insight chỉ nạp phần linh thạch còn thiếu cho các trận bàn đã lắp và Tụ linh. Khi luyện hóa chỉ trả phí duy trì. Đổi kế hoạch hoặc hủy đều không mất phí.',
    'Nguồn chi trả','Tại trụ sở, lần bế quan này dùng túi đồ hoặc ngân khố đã chọn. Chọn Tắt để bỏ qua nạp quỹ. Nếu thiếu linh thạch, rút ngắn thời gian, đổi nguồn hoặc chọn Tắt. Quản lý quỹ thủ công tại Trận nhãn.'],
  ['Bế quan','Đan dược và công pháp',
    'Bế quan → Trước khi bế quan','Xem các loại đan phù hợp với cảnh giới và thời gian đã chọn. Nút Chọn dùng chức năng chọn đan của trò chơi. Có thể chỉnh số lượng trong mục Đan tu luyện trước khi nhập định.',
    'Kinh mạch → Bộ','Nếu có bộ nhanh hơn, trò chơi sẽ hỏi trước khi nhập định. Chọn Thôi để xem lại các bộ hoặc Tiếp tục để giữ bộ đang dùng. Mở Công pháp để so sánh tốc độ trước khi dùng đan. Đột phá so sánh riêng phần cộng từ công pháp.'],
  ['Động phủ','Gieo trồng và kho dùng chung',
    'Sơn trang → Linh điền','Bật “Dùng chung kế hoạch cho mọi động phủ” rồi bật chăm sóc ở từng linh điền. Nhấn “Trồng vào luống trống” hoặc để thời gian trôi tiếp. Hệ thống ưu tiên bù những loại còn thiếu. Nếu bật “Trồng cả luống dư”, hệ thống sẽ dùng hạt giống còn trong kho theo thứ tự ưu tiên, kể cả khi hết giống của loại khác.',
    'Kho đồ → Liên kết','Lắp Truyền tống trận ở Trận nhãn của cả hai động phủ. Chỉ có cổng tông môn thì chưa đủ. Chọn “Tại đây” để xem riêng động phủ này. Mở danh sách linh điền để xem các kho đã nối. Tĩnh thất tông môn vẫn tách riêng.'],
  ['Sơn trang','Ưu tiên sản xuất',
    'Sơn trang → Mức dự trữ','Sắp xếp theo phẩm, tên, số còn thiếu hoặc số lượng. Nhấn “Đặt thứ tự ưu tiên” để lưu. Các món đang ẩn giữ nguyên thứ hạng.',
    'Ao, Chuồng và Ủ chế','Bật chăm sóc ở từng mục. Khi thời gian trôi tiếp, mọi ô đã có sản vật đều được thu dù đã đủ mức dự trữ. Ưu tiên nguyên liệu trong kho tại đây rồi mới đến kho liên kết. Đồ dư chuyển sang kho liên kết còn chỗ. Nhấn “Thu tất cả” để tự thu vào túi.',
    'Ô trống ở ao và chuồng','Chọn con giống cho ô trống. Chọn “Cả hai” để tìm ở kho tại đây trước, rồi kho liên kết, cuối cùng là túi đồ. Chọn “Kho liên kết” để không dùng đồ trong túi. Đặt mức dự trữ lớn hơn 0 để tự động thả giống.'],
  ['Kho đồ','Nhập số lượng chính xác',
    'Kho đồ → Trong kho hoặc Trong túi','Chọn một chồng, nhấn vào số giữa − và + rồi nhập số lượng muốn chuyển. Nhấn Lấy hoặc Cất để xác nhận. Cũng có thể nhập số lượng trong mục Phủ đệ.',
    'Giới hạn','Nhập số nguyên từ 1 đến số lượng hiện có. Khi lấy đồ, nút “Tối đa” vẫn giữ lại hạt giống để dành. Nhấn Enter để xác nhận hoặc Esc để khôi phục số lượng trước đó.'],
  ['Kho đồ','Dự trữ hạt giống',
    'Kho đồ → Trong kho','Bật “Giữ 1 hạt mỗi loại” tại từng kho muốn để dành hạt giống. Luyện chế, ủ chế (kể cả tự động) và lấy đồ đều giữ lại một hạt giống cho mỗi loại linh dược trồng được. Vẫn có thể trồng hoặc chuyển hạt cuối cùng về phủ đệ.'],
  ['Gia tộc','Phân công nhân sự',
    'Gia vụ → Người','“Hiện tại” chỉ người đang giữ chức đã chọn. “Đã bổ nhiệm” chỉ người đang giữ chức khác. Bổ nhiệm vào chức mới sẽ bỏ trống chức cũ. Chi nhánh và nhiệm vụ tạm thời hiện riêng.'],
  ['Nhân sự','Gặp người tham gia nghị sự',
    'Vào thẳng','Nhân sự mở ngay danh sách nếu lựa chọn còn lại chỉ là rời đi. Các lựa chọn đặc biệt vẫn hiện.',
    'Gặp người bỏ phiếu','Mở Tín nhiệm rồi nhấn vào người có thể gặp để trò chuyện, tặng quà hoặc luận đạo. Quay lại Tín nhiệm để cập nhật danh sách. Người vắng mặt vẫn được tính.'],
  ['Tông môn và gia tộc','Ý nghĩa từng chỉ số',
    'Sự vụ → Uy danh hoặc Danh vọng','Nhấn vào chỉ số để xem thay đổi tỉ lệ ngoại giao, ngưỡng Chiêu hàng và cơ hội nhận quà hằng năm từ mỗi trấn đủ điều kiện. Cột mục tiêu cho thấy kết quả nếu chỉ số ổn định ở mức mục tiêu hiện tại.',
    'Chỉ số khác','Nhấn vào thẻ để xem ảnh hưởng đến thực lực cơ bản, lòng trung của chư hầu, dự trữ ngân khố hay phòng thủ. Bên dưới là nguồn gốc chỉ số và thay đổi một lần.'],
  ['Bậc','Nâng bậc gia tộc và tông môn',
    'Sự vụ → Bậc','Xem chính xác các chỉ số, số kỳ nghị sự liên tiếp, cảnh giới, địa điểm và chi phí ngân khố. “Mọi bậc” liệt kê từng lần nâng bậc cùng quyền lợi. Khi sẵn sàng, chọn “Nâng bậc” trên màn hình chính.',
    'Sự vụ → Danh hiệu','Xem điều kiện của từng danh hiệu và mức tăng mục tiêu Danh vọng hoặc Uy danh. Không cần danh hiệu để nâng bậc.'],
  ['Tín nhiệm','Nghị sự tông môn và gia tộc',
    'Ai được tính?','Nhấn Tín nhiệm trong Tông vụ hoặc Gia vụ. Người bỏ phiếu được xếp theo thiện cảm tăng dần. Nhấn tên để gặp hoặc nút thông tin để xem giới hạn và thay đổi chính sách. Được quá nửa ủng hộ sẽ ngăn trưởng lão mưu phản. Nếu đã có âm mưu, vẫn cần xử lý.',
    'Đóng góp','Xem trước số người ủng hộ trước khi nộp linh thạch. Với người quen, trò chuyện và tặng quà chỉ tăng thiện cảm đến 40. Cần cách khác để vượt ngưỡng bỏ phiếu.'],
  ['Phủ đệ','Chuyển đồ trong kho',
    'Kho liên kết','Mở Kho đồ ở động phủ rồi chọn Phủ đệ để chuyển đồ về gia tộc. Kiểm tra nguồn, số lượng và chỗ trống trước khi gửi.',
    'Quyền sở hữu','Phủ đệ gia tộc nhận các món đã chọn. Ngân khố thế lực và các nâng cấp đã trả tiền vẫn giữ nguyên tại chỗ.'],
  ['Chưởng môn','Bế quan và bảo vệ động phủ',
    'Âm mưu của trưởng lão','Bế quan kết thúc sớm nếu trưởng lão mưu phản. Hãy xử lý âm mưu trước khi bế quan lại. Nếu bỏ mặc đến kỳ nghị sự tiếp theo, ngươi vẫn có thể mất chức.',
    'Bị phế truất','Đồ hoàn trả ưu tiên đưa về phủ đệ gia tộc. Kiểm tra túi đồ để tìm phần dư. Giành lại cùng tông môn và mở lại động phủ để khôi phục các công trình đã mua, cây đang trồng và mẻ đang ủ. Cả hai tính năng mặc định bật trong Mod → Quiet Insight.'],
  ['Tông môn và gia tộc','Tự chọn phẩm ở xưởng',
    'Kinh doanh → Xưởng','Khi làm Gia chủ hoặc Chưởng môn, bật “Tự chọn phẩm” ở từng xưởng muốn quản lý. Xưởng chọn phẩm có lãi cao nhất ngay và xét lại mỗi năm, kể cả khi bế quan.',
    'Lãi và lỗ','Ước tính đã tính nguyên liệu, nhu cầu thị trường, phí hộ tống và rủi ro của thương đội. Nếu không có phẩm nào có lãi, xưởng nghỉ và xét lại vào năm sau. Thiếu người quản lý hoặc có người nhiếp chính thì tạm dừng đổi phẩm.',
    'Chọn thủ công','Nhấn vào một phẩm hoặc Nghỉ để tắt tự chọn phẩm cho xưởng đó. Cũng có thể tắt công tắc để giữ phẩm hiện tại. Lựa chọn lưu trên thiết bị này theo nhân vật và nhiệm kỳ.'],
  ['Tông môn và gia tộc','Rút quỹ và cống nạp',
    'Tông môn → Kho hoặc Gia tộc → Kho','Khi đứng đầu, bật “Tự rút (không bị trách)” riêng cho từng ngân khố. Cuối kỳ, nếu ở trụ sở hoặc chi nhánh đang hoạt động, ngươi sẽ rút phần còn được phép mà không bị trách. Rút thủ công cũng tính vào hạn mức.',
    'Gia vụ → Ngoại giao','Nhấn “Mức cống ⓘ” để so sánh khoản cống nạp, mức thay đổi lòng trung và mục tiêu.'],
  ['Luyện chế','Theo dõi bí phương',
    'Luyện chế → Chọn bí phương','Nhấn “Theo dõi bí phương” để xem còn thiếu nguyên liệu nào. Khi ở nhà, ngươi có thể dùng nguyên liệu từ túi đồ, kho hoặc cả hai.'],
  ['Mua bán','Quỷ thị',
    'Chọn hàng để trao đổi','Nhấn vào biểu tượng để thêm một món. Nhấn giữ biểu tượng hoặc nhấn vào nhãn để xem chi tiết kể cả khi vật phẩm đã khóa. Giữ Shift và nhấp chuột để thêm cả chồng có thể dùng.',
    'Danh sách và Lưới','Chế độ Danh sách hiện tên, phẩm và nhãn. Nhấn vào tên để xem thẻ vật phẩm đầy đủ. Có thể bỏ món đã chọn khỏi khay như thường lệ.'],
  ['Mua bán','Bán đồ và giao hàng',
    'Túi đồ → Đánh dấu bán','Tại cửa hàng, chọn “Bán đồ đã đánh dấu”. Mỗi công pháp dùng trong bộ kinh mạch đã lưu sẽ được giữ lại một bản.',
    'Theo dõi và giao hàng → Đơn hàng','Xem tiến độ giao hàng và biên nhận.'],
  ['Bản đồ','Hạng động phủ và hoạt động',
    'Thêm → Bản đồ → Địa điểm','Nhấn ✓ để chọn hoặc ✕ để loại một mức sao, hoạt động hay sự kiện. Nhấn lần nữa để bỏ điều kiện đó. “Tất cả” và “Bất kỳ” chỉ áp dụng cho hoạt động và sự kiện đã chọn. Điều kiện loại luôn có hiệu lực. Nhấn vào kết quả để tìm trên bản đồ. Chọn “Xóa bộ lọc” để hiện lại mọi địa điểm.',
    'Bản đồ → Thông tin địa điểm','Nhấn vào nơi đã ghé thăm để xem hạng động phủ. Khi chuyển nhà, ngươi có thể so sánh hai nơi sau khi tính cả hiệu quả của trận pháp tụ linh đang hoạt động.'],
  ['Nhân vật','Đặt tên các bộ',
    'Nhân vật → Kinh mạch · Túi đồ → Đổi tên','Nhập tên cho từng bộ đã mở khóa rồi nhấn “Lưu tên”. Để trống để chỉ hiện số. Tên đi theo nhân vật khi xuất hoặc nhập bản lưu.',
    'Tên cũng hiện ở','Bế quan, Đột phá, ghi chú bảo vệ vật phẩm và xem trước trận đấu. Đổi tên không chuyển bộ, di chuyển vật phẩm hay tốn thời gian.'],
  ['Chiến đấu','Bộ kinh mạch và tốc độ trận đấu',
    'Trước trận → Kinh mạch','Nhấn vào bộ đang dùng để so sánh với các bộ đã lưu. Chọn một bộ đầy đủ để dùng ngay trong trận mà không mất lượt. Sau trận vẫn giữ bộ đó. Tắt tự động đánh nhanh nếu muốn xem xét từng trận.',
    'Ẩn chiêu thức','Chiêu thức ẩn vẫn được trang bị. Bảng so sánh đánh dấu các chiêu đã ẩn vì chế độ tự động vẫn có thể dùng chúng. Thay đổi trong mục Tự động của trò chơi.',
    'Chiến đấu → Tự động','Nhấn số tốc độ để chuyển từ ×5 qua ×10, ×20, ×40, ×80 rồi về ×1. Tốc độ áp dụng cho hoạt ảnh và hành động tự động. Thiết bị này ghi nhớ lựa chọn cho các trận sau.']
];
function qiFeatureList(doc){
  const list=doc.createElement('ul');
  list.className='qi-overview';
  list.setAttribute('aria-label','Hướng dẫn sử dụng Quiet Insight');
  for(const [topic,brief,...notes] of qiFeatures){
    const item=doc.createElement('li'),detail=doc.createElement('details');
    const label=doc.createElement('summary'),head=doc.createElement('strong');
    head.textContent=topic;
    label.append(head,' · '+brief);
    detail.appendChild(label);
    for(let i=0;i<notes.length;i+=2){
      const path=doc.createElement('b'),body=doc.createElement('p');
      path.textContent=notes[i];body.textContent=notes[i+1];
      detail.append(path,body);
    }
    item.appendChild(detail);
    list.appendChild(item);
  }
  return list;
}
function qiModOverview(){
  for(const box of document.querySelectorAll('.mod-ct>.mota')){
    // Only replace our own summary. Leave other mods and pack notices alone.
    if(box.querySelector('.qi-overview')||box.textContent.replace(/\s+/g,' ').trim()!==qiSummary)continue;
    const row=box.parentElement.previousElementSibling;
    if(!row?.textContent.includes('Quiet Insight'))continue;
    box.replaceChildren(qiFeatureList(box.ownerDocument));
  }
}

// Keep the per-life, per-store settings. Use the Spirit Field's own
// planting rule so fish and other non-plantable ingredients stay available.
const qiReservePref=ID+'.storehouse.1';
let qiReserves=new Set();
function qiReserveKey(run,dp,slot){
  for(const [id,st] of Object.entries(run.admin||{})){
    if(st.seatCave===dp)return 'seat:'+orderKey(run,id,dp);
  }
  return 'cave:'+orderKey(run,slot,dp);
}
function qiKeepOne(run,dp,slot=run?.viTri){
  return !!(qiReserves.size&&slot&&dp&&qiReserves.has(qiReserveKey(run,dp,slot)));
}
function qiIsSeed(id){
  const item=tt.content.items.get(id);
  return !!item&&tt.core.index.canSow(item);
}
function qiReserveCount(run,dp,id,slot=run?.viTri){
  return qiKeepOne(run,dp,slot)&&qiIsSeed(id)?1:0;
}
// Storage uses the same trade panel and stepper as shops. Mark only the
// quantity of the selected storage stack. Let the game handle every move.
function qiSetupStorageInput(handle){
  const trade='hud/ui/TradeModal',stepper='hud/ui/Stepper';
  const can=(path,name)=>handle.patchable(path).some(p=>p.path===path&&p.names?.includes(name));
  if(!can(trade,'TradeModal')||!can(stepper,'Stepper'))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  function Amount({value,max,onChange,invalid,edit,label}){
    const prior=R.useRef(value),first=R.useRef(false);
    return h('input',{className:'qi-store-count',type:'text',inputMode:'numeric',pattern:'[0-9]*',
      autoComplete:'off',enterKeyHint:'done',spellCheck:false,
      'aria-label':label+' · Số lượng từ 1 đến '+max,'aria-invalid':invalid!==null,
      value:invalid??String(value),style:{width:'clamp(3.1em, '+(String(max).length+1.5)+'ch, 8em)'},
      onFocus:e=>{prior.current=value;first.current=true;e.currentTarget.select()},
      onClick:e=>{if(first.current)e.currentTarget.select();first.current=false},
      onChange:e=>{
        first.current=false;
        const s=e.currentTarget.value,n=Number(s);
        if(!/^[0-9]+$/.test(s)||!Number.isSafeInteger(n)||n<1||n>max){edit(s);return}
        onChange(n);
      },
      onKeyDown:e=>{
        e.stopPropagation();
        if(e.nativeEvent.isComposing)return;
        if(e.key==='Escape'){
          e.preventDefault();onChange(Math.min(max,prior.current));e.currentTarget.blur();
        }else if(e.key==='Enter'){
          e.preventDefault();
          if(invalid===null)e.currentTarget.blur();else e.currentTarget.select();
        }
      }});
  }
  handle.patch(stepper,'Stepper',base=>function(props){
    const row=base.apply(this,arguments);
    if(!props.qiQuantity)return row;
    return safe('ô nhập số lượng trong kho',()=>{
      const parts=row?.props?.children;
      if(!Array.isArray(parts)||row.props.className!=='bo-dem'||parts[2]?.type!=='b')return row;
      const input=h(Amount,{...props.qiQuantity,value:props.value,max:props.max,onChange:props.onChange});
      return clone(row,{},...parts.map((part,i)=>{
        if(i===2)return input;
        // Both end buttons can repair a mistyped amount, even if the
        // game's last valid selection was already at that endpoint.
        if(props.qiQuantity.invalid!==null&&(i===0||i===4)&&part?.type==='button')
          return clone(part,{disabled:false});
        return part;
      }));
    },row);
  });
  handle.patch(trade,'TradeModal',base=>function(props){
    const tree=base.apply(this,arguments);
    const [draft,setDraft]=R.useState(null);
    if(!live||!tree||!props.tabs?.some(t=>t.key==='kho')||!props.tabs.some(t=>t.key==='tui'))return tree;
    return safe('số lượng trong kho',()=>{
      const body=tree.props.children,rows=body?.props?.children;
      if(!Array.isArray(rows))return tree;
      const tabKey=rows.find(r=>r?.props?.items?.some?.(t=>t.key==='kho'))?.props.value;
      const tab=props.tabs.find(t=>t.key===tabKey);
      const content=rows.find(r=>r?.props?.className==='ui-trade-content has-selection');
      const grid=content?.props.children[0]?.props.children;
      const entry=tab?.entries.find(e=>e.key===grid?.props?.selectedKey);
      const key=entry&&!entry.lockedReason&&!entry.short&&entry.maxQty>1?
        JSON.stringify([tab.key,entry.key,entry.maxQty]):null;
      if(draft&&draft.key!==key)setDraft(null);
      if(!key)return tree;
      const invalid=draft?.key===key?draft.text:null;
      const edit=text=>setDraft({key,text});
      const replace=(el,old,next)=>clone(el,{children:el.props.children.map(x=>x===old?next:x)});
      function walk(el){
        if(Array.isArray(el)){
          const out=el.map(walk);
          return out.some((c,i)=>c!==el[i])?out:el;
        }
        if(!R.isValidElement(el))return el;
        const p=el.props;
        if(el===grid)return invalid===null?el:clone(el,{onConfirmSelection:()=>{}});
        if(p.className==='ui-trade-quantity'){
          const step=p.children.find(c=>c?.props?.min===1&&c.props.max===entry.maxQty);
          if(!step||!Number.isSafeInteger(entry.maxQty)||typeof step.props.onChange!=='function')return el;
          const next=clone(step,{key,edges:'Tối đa',qiQuantity:{invalid,edit,label:tab.actionLabel},
            onChange:n=>{setDraft(null);step.props.onChange(n)}});
          return replace(el,step,next);
        }
        if(invalid!==null&&p.className==='ui-trade-detail-actions'){
          const button=p.children[0];
          return clone(el,{},clone(button,{disabled:true,onClick:undefined}),...p.children.slice(1),
            h('span',{className:'qi-count-error',role:'status'},'Nhập 1–'+entry.maxQty));
        }
        const children=walk(p.children);
        return children===p.children?el:clone(el,{children});
      }
      return clone(tree,{},clone(body,{children:walk(rows),...(invalid!==null?{onEnter:()=>{}}:{})}));
    },tree);
  });
}

function qiSetupReserve(handle){
  const core='core/progress/dong_phu',panel='hud/screens/ManDongPhu';
  const can=(path,name)=>handle.patchable(path).some(p=>p.path===path&&p.names?.includes(name));
  if(!can(core,'layKho')||!can(panel,'StorageModal'))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement,L=tt.core.index;
  safe('thiết lập kho',()=>{
    const data=JSON.parse(localStorage.getItem(qiReservePref)||'[]');
    if(Array.isArray(data))qiReserves=new Set(data.filter(x=>typeof x==='string'));
  });
  // The game calls layKho both for a single transfer and for each visible
  // stack in Take All. Recheck in the action to cover stale or rapid taps.
  handle.patch(core,'layKho',original=>function(ctx,id,qty=1,...rest){
    if(!live||!qiReserves.size||!ctx?.run)return original.apply(this,arguments);
    const dp=L.dongPhuTai(ctx,ctx.run.viTri);
    if(!qiReserveCount(ctx.run,dp,id))return original.apply(this,arguments);
    const n=Math.min(qty,(dp.kho[id]||0)-1);
    if(!Number.isSafeInteger(n)||n<=0)return 'Đã giữ lại hạt giống cuối cùng để trồng.';
    return original.call(this,ctx,id,n,...rest);
  });
  handle.patch(panel,'StorageModal',original=>function(props,...args){
    const base=original.call(this,props,...args);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [error,report]=R.useState('');
    const [,refresh]=R.useReducer(x=>x+1,0);
    if(!ready||!base||!props?.store||!props.run)return base;
    return safe('công tắc kho',()=>{
      const {run,store}=props,slot=run.viTri,dp=L.dongPhuTai({run,content:tt.content},slot);
      // The sect Quiet Room shares this modal but has its own inventory.
      if(!dp||dp.kho!==store)return base;
      const {tabs}=base.props,tab=tabs?.find(t=>t.key==='kho');
      if(!Array.isArray(tab?.entries))return base;
      const key=qiReserveKey(run,dp,slot),enabled=qiReserves.has(key);
      function change(checked){
        try{
          const next=new Set(qiReserves);
          if(checked)next.add(key);else next.delete(key);
          if(next.size)localStorage.setItem(qiReservePref,JSON.stringify([...next]));
          else localStorage.removeItem(qiReservePref);
          qiReserves=next;report('');refresh();
        }catch{report('Không lưu được. Vẫn dùng thiết lập cũ.')}
      }
      const control=h('div',{className:'qi-keep-one'},
        h('label',{className:'ui-toggle'+(enabled?' bat':'')},
          h('input',{type:'checkbox',checked:enabled,onChange:e=>change(e.target.checked)}),
          h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,'Giữ 1 hạt mỗi loại')),
        error&&h('small',{role:'alert',className:'chu-do'},error),
        enabled&&h('small',null,'Khi luyện chế, ủ chế hoặc lấy đồ, kho giữ lại một hạt giống cho mỗi loại linh dược trồng được. Có thể dùng hạt cuối cùng để trồng.'));
      const header=filter=>h(R.Fragment,null,typeof tab.header==='function'?tab.header(filter):tab.header,control);
      const next={...tab,header};
      if(enabled){
        const held=new Set();
        next.maxLabel='Tối đa';
        next.entries=tab.entries.map(entry=>{
          if(!qiIsSeed(entry.key))return entry;
          const maxQty=Math.max(0,Math.min(entry.maxQty,entry.count-1));
          if(!maxQty)held.add(entry.key);
          return {...entry,maxQty,lockedReason:entry.lockedReason||(!maxQty?'Giữ lại hạt giống cuối cùng để trồng':undefined),
            notes:maxQty?[...(entry.notes||[]),maxQty+' có thể lấy · Giữ lại 1 hạt']:entry.notes};
        });
        if(tab.footerStart)next.footerStart=filter=>{
          const all=tab.footerStart(filter),ids=all?.props?.ids;
          if(!Array.isArray(ids))return all;
          return clone(all,{ids:ids.filter(id=>!held.has(id)),tip:'Lấy các chồng đang hiện, giữ lại một hạt giống cho mỗi loại linh dược trồng được.'});
        };
      }
      return clone(base,{tabs:tabs.map(t=>t===tab?next:t)});
    },base);
  });
}

// Preview all three rates with the game's own read-only calculators. Never
// change a tribute selection, even temporarily, to populate the tooltip.
function qiTributeQuotes(v,clan){
  return tt.game.read(ctx=>{
    const L=tt.core.index,V=tt.core['admin/vassal'],owner=L.adminForScope(ctx,clan);
    const st=owner?.st,subject=st?.vassals?.[v.key];
    if(!subject||st.role!=='head'||!V)return;
    const names=tt.src['hud/screens/admin/AdminDiplomacy']?.TRIBUTE_NAME?.()||['Nhẹ','Vừa','Nặng'];
    const quotes=names.map((name,tribute)=>{
      const copy={...st,vassals:{...st.vassals,[v.key]:{...subject,tribute}}};
      const args=[ctx,owner.key,copy,v.key];
      return {name,stones:Math.round(V.tributeOf(...args)),trend:Math.round(V.loyaltyTrend(...args)),goal:Math.round(V.loyaltyGoal(...args))};
    });
    // If the game changes its rules or another mod changes the live row,
    // fall back to the explanation instead of displaying stale projections.
    const chosen=quotes[v.tribute];
    if(quotes.length===3&&quotes.every(q=>[q.stones,q.trend,q.goal].every(Number.isFinite))&&
      chosen?.stones===v.tributeStones&&chosen.trend===v.trend&&subject.tribute===v.tribute)return quotes;
  });
}
function QiTributeTip({v,clan,id}){
  const h=tt.React.createElement,quotes=safe('mức cống',()=>qiTributeQuotes(v,clan),null);
  return h('div',{className:'qi-tribute-tip',id},
    h('b',null,'Cống của chư hầu · '+v.name),
    h('div',null,'Mức cống hằng năm càng cao, kho nhà càng thu được nhiều linh thạch nhưng mục tiêu lòng trung càng thấp.'),
    quotes&&h('table',null,
      h('thead',null,h('tr',null,...['Mức','Linh thạch','Lòng trung','Mục tiêu'].map((label,i)=>h('th',{key:label,scope:'col'},label,i===1||i===2?h('span',null,i===1?'mỗi năm':'mỗi kỳ'):null)))),
      h('tbody',null,quotes.map(({name,stones,trend,goal},i)=>h('tr',{key:i,'aria-current':i===v.tribute?'true':undefined},
        h('th',{scope:'row'},name),h('td',null,stones),h('td',null,trend>0?'+'+trend:trend||'0'),h('td',null,goal))))),
    h('div',null,'Lòng trung hiện là '+v.loyalty+'/100. Càng gần mục tiêu, lòng trung càng ít thay đổi qua mỗi kỳ.'));
}
function QiTributeHelp({v,clan}){
  const h=tt.React.createElement,{tip,hide}=tt.src['hud/ui/Tip'].useTip();
  const touch=tt.React.useRef(false),id=tt.React.useId();
  const events=tip(h(QiTributeTip,{v,clan,id}),undefined,undefined,'giu',el=>el.parentElement.getBoundingClientRect());
  // The native tip supports taps on terms on all three game versions.
  // Older versions reserve button taps for actions and hide their tips.
  return h('span',{className:'qi-tribute-help',role:'term','aria-describedby':id,
    'aria-label':'Mức cống của '+v.name+'. Mức cống hằng năm càng cao, mục tiêu lòng trung càng thấp.',
    ...events,tabIndex:0,
    // Ignore the synthetic mouse exit generated by a tap. The native tip
    // provider still closes the card on a second tap, outside tap or scroll.
    onPointerDown:e=>{touch.current=e.pointerType==='touch'},
    onPointerMove:e=>{if(e.pointerType==='mouse')touch.current=false},
    onMouseLeave:e=>{if(!touch.current)events.onMouseLeave?.(e)},
    onKeyDown:e=>{if(e.key==='Escape'&&document.querySelector('.qi-tribute-tip')){e.stopPropagation();hide()}}},
    h('span',null,'Mức cống'),h('svg',{'aria-hidden':true,width:18,height:18,viewBox:'0 0 18 18'},
      h('circle',{cx:9,cy:9,r:7.5,stroke:'currentColor',strokeWidth:1.4,fill:'none'}),
      h('circle',{cx:9,cy:5.8,r:1,fill:'currentColor'}),
      h('path',{d:'M9 9v3.4',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round'})));
}
// Read roles by person ID. Two retainers can share a name. Keep the game's
// candidate order, selection handlers, restrictions and stat chips intact.
function qiSetupHousehold(handle){
  const R=tt.React,h=R.createElement,views=new WeakMap();
  function patch(screen,name,decorate){
    const path='hud/screens/admin/'+screen;
    if(!handle.patchable('hud/').some(m=>m.path===path&&m.names.includes(name)))return;
    handle.patch(path,name,base=>function(props){
      const tree=base.apply(this,arguments);
      if(!live||!tree)return tree;
      return safe('gia vụ '+name,()=>decorate(tree,props),tree);
    });
  }
  patch('AdminPeople','AdminPeople',(tree,{view})=>{
    if(view?.duty)views.set(view.duty,view);
    return tree;
  });
  function markers(view,person,office,branch){
    const run=tt.state().run,id=person.id,badges=[];
    const add=(role,text)=>badges.push(h('span',{key:badges.length,className:'qi-job','data-role':role},text));
    const held=view.offices?.find(o=>o.holder?.id===id);
    const role=held?.name||person.holds;
    if(role){
      const current=office&&(office.holder?.id===id||held?.id===office.id);
      add(current?'current':'assigned',(current?'Hiện tại · ':'Đã bổ nhiệm · ')+role);
    }
    for(const b of view.branches?.rows||[])if(b.keeper?.id===id){
      const current=branch&&branch.index===b.index;
      add(current?'current':'assigned',(current?'Hiện tại · ':'')+'Chi nhánh · '+b.name);
    }
    const job=run.errands?.find(j=>j.npc===id);
    if(job)add('duty',({training:'Huấn luyện',reclaim:'Thu hồi hàng',envoy:'Đi sứ',plot:'Đang làm nhiệm vụ'})[job.kind]||'Đang đi việc');
    const task=run.attendantJobs?.find(j=>j.npc===id);
    if(task)add('duty',({sell:'Đang bán hàng',buy:'Đang mua hàng',store:'Đang giao hàng'})[task.kind]||'Đang làm nhiệm vụ');
    for(const st of Object.values(run.admin||{})){
      if(st.guardInvite?.npc===id&&st.guardInvite.until>=run.nam)add('duty','Đang canh gác');
      if(st.craftOrders?.some(j=>j.npc===id))add('duty','Đang luyện chế');
    }
    if(!badges.length)return null;
    return h('span',{className:'qi-jobs'},...badges);
  }
  function list(tree,props,candidates){
    const view=props.view||views.get(props.duty);
    if(!view||!candidates?.length)return tree;
    const byId=new Map(candidates.map(p=>[String(p.id),p]));
    function walk(el){
      if(Array.isArray(el))return el.map(walk);
      if(!R.isValidElement(el))return el;
      const {className,children}=el.props;
      if(className==='ql-dong'&&el.key!=null&&byId.has(String(el.key))){
        const p=byId.get(String(el.key)),jobs=markers(view,p,props.o,props.b);
        if(!jobs||!Array.isArray(children))return el;
        const parts=children.map(part=>{
          if(part?.props?.className!=='chinh')return part;
          let line=part.props.children;
          // Office subtitles already mention the post in small text.
          if(p.holds&&line?.props?.p?.id===p.id)line=R.cloneElement(line,{extra:undefined});
          return R.cloneElement(part,{},line,jobs);
        });
        return R.cloneElement(el,{children:parts});
      }
      if(!children||typeof children!=='object')return el;
      return R.cloneElement(el,{children:walk(children)});
    }
    return walk(tree);
  }
  patch('AdminPeople','Office',(tree,p)=>list(tree,p,p.o?.options));
  patch('AdminHoldings','BranchLine',(tree,p)=>list(tree,p,p.b?.candidates));
  patch('AdminDuty','ErrandBlock',(tree,p)=>p.open?list(tree,p,p.duty?.errand?.people):tree);
  patch('AdminDuty','GuardBlock',(tree,p)=>p.open?list(tree,p,p.duty?.guard?.options):tree);
  patch('AdminDuty','AttendantBlock',(tree,p)=>{
    const view=views.get(p.duty),parts=tree.props.children;
    if(!view||!Array.isArray(parts)||!parts[0]?.props?.title||!p.person)return tree;
    const jobs=markers(view,p.person);
    if(!jobs)return tree;
    const title=h(R.Fragment,null,parts[0].props.title,jobs);
    return R.cloneElement(tree,{},R.cloneElement(parts[0],{title}),...parts.slice(1));
  });
}

function qiSetupTribute(handle){
  const path='hud/screens/admin/AdminDiplomacy';
  if(!tt.src['hud/ui/Tip']?.useTip||!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('VassalLine')))return;
  handle.patch(path,'VassalLine',base=>function(props,...args){
    const row=base.call(this,props,...args);
    if(!live||!props?.v||!row)return row;
    return safe('hướng dẫn cống nạp',()=>{
      const R=tt.React,h=R.createElement,cols=row.props.children;
      const body=Array.isArray(cols)&&cols.find(c=>c?.props?.className==='chinh');
      const parts=body?.props?.children;
      const levels=Array.isArray(parts)&&parts.find(c=>c?.props?.className?.split(' ').includes('dg-cong'));
      if(!levels)return row;
      const controls=h('div',{className:'qi-tribute-controls'},h(QiTributeHelp,{v:props.v,clan:props.clan}),levels);
      const next=R.cloneElement(body,{},...parts.map(el=>el===levels?controls:el));
      return R.cloneElement(row,{},...cols.map(el=>el===body?next:el));
    },row);
  });
}

// Use the same limit before harvest, when choosing ingredients and at
// debit. Planting still uses the full unlocked stack.
function qiBrewSupply(run,dp,id,slot){
  const n=supply(run,dp,id);
  return n>0?n-qiReserveCount(run,dp,id,slot):0;
}
function qiIngredientStock(run,dp,slot=run.viTri){
  const raw=dp.kho||{};
  if(!qiKeepOne(run,dp,slot))return raw;
  const free={};
  for(const [id,n] of Object.entries(raw)){
    const count=n-qiReserveCount(run,dp,id,slot);
    if(Number.isSafeInteger(count)&&count>0)free[id]=count;
  }
  return free;
}

// Settlements use a manor's neutral site multiplier. Moving carries the
// existing cave and any active formations with it. A full town or a locked
// gate can prevent a move today without changing the potential of the site.
function qiManorRating(ctx,lib,slot,own){
  const run=ctx.run,clan=lib.clanAdmin(ctx),st=clan?.st;
  const home=st?.seatSlot??run.factionOverlay?.[clan?.key]?.slot;
  const here=!!own||home===slot||lib.seatOwnerAt?.(ctx,slot)?.st?.kind==='clan';
  const carry=!here&&st?.role==='head'&&st.seatCave&&st.seatSlot;
  const site=own?.heSo??(carry?st.seatCave.heSo:1);
  const arrays=own?lib.formationsAt(ctx,slot):carry?lib.formationsAt(ctx,carry):[];
  // Residents have gate access. Keep the town kind intact (particularly
  // the capital qi floor), without founding a cave or recording a visit.
  const view={...ctx,run:{...run,viTri:slot,gateInside:slot}};
  const nativeQi=lib.linhKhiTai(view,slot,arrays,true);
  const qi=own||run.tongMon?.slot===slot?nativeQi:qiSpringQi(view,slot,nativeQi);
  const factor=site*qi.heSo;
  if(!Number.isFinite(factor)||factor<=0)return;
  const stars=caveStars(factor),growth=gardens?growthBonus(stars):0;
  const active=arrays.some(a=>a.kind==='tu_linh'&&a.f>0);
  return {stars,speed:caveSpeed(factor),own:here,manor:true,active,spring:qiSpringLabel(ctx,slot),
    label:here?'Phủ đệ của ngươi':'Xem trước phủ đệ',
    rate:'Linh khí '+qi.ten.toLowerCase(),qi:'Tốc độ tu luyện '+times(factor),
    breakdown:'Địa thế '+times(site)+' · Linh khí '+qi.ten.toLowerCase()+' '+times(qi.heSo)+' = '+times(factor)+
      (active?' · Đã tính trận tụ linh đang hoạt động':''),
    herbs:growth?'Linh dược lớn nhanh hơn '+growth+'% · Chỉ áp dụng cho cây mới gieo':''};
}
function qiSetupManors(handle){
  const R=tt.React,h=R.createElement;
  function score(view,label){
    return h('div',{className:'qi-site-score','data-stars':view.stars},
      h('span',null,view.spring?label+' · '+view.spring:label),
      h('span',{className:'qi-site-stars',ref:el=>{
        if(el)el.replaceChildren(starBadge(el.ownerDocument,view));
      }}));
  }
  // The new relocation dialog is shared by manors and sects.
  const shared=handle.patchable('hud/screens/admin/MoveSeatDialog').some(f=>f.names.includes('MoveSeatDialog'));
  for(const name of ['FoundDialog',shared?'MoveSeatDialog':'MoveManorDialog']){
    const path='hud/screens/admin/'+name,move=name!=='FoundDialog';
    if(!handle.patchable(path).some(f=>f.path===path&&f.names.includes(name)))continue;
    handle.patch(path,name,base=>function(props,...rest){
      const modal=base.call(this,props,...rest);
      if(!live||!modal||(!move&&props?.route!=='manor'))return modal;
      if(move&&shared&&tt.state().run?.active?.waiting?.kind!=='move_manor')return modal;
      return safe('xem trước phủ đệ',()=>{
        const body=modal.props.children,run=tt.state().run;
        if(!R.isValidElement(body)||body.props.className!=='fd-body'||!run)return modal;
        const next=caveAt(run.viTri);
        if(!next?.manor)return modal;
        const home=move&&read((ctx,L)=>{
          const c=L.clanAdmin(ctx);
          return c?.st.seatSlot??ctx.run.factionOverlay?.[c?.key]?.slot;
        });
        const old=home&&home!==run.viTri&&caveAt(home);
        const panel=h('section',{className:'qi-manor-score','aria-label':'Hạng động phủ tại phủ đệ'},
          h('b',null,'Hạng động phủ tại phủ đệ'),h('small',null,'So sánh tốc độ tu luyện với động phủ thường.'),
          old?.rate&&score(old,'Hiện tại'),
          score(next,move?'Nơi mới':'Nơi này'),
          h('small',null,next.rate+(next.active?' · Đã tính trận tụ linh đang hoạt động':'')+
            (next.herbs?' · '+next.herbs:'')));
        return R.cloneElement(modal,{},R.cloneElement(body,{},panel,body.props.children));
      },modal);
    });
  }
}

// Map filters are a temporary view for this life. No save fields, encounter
// refreshes or travel actions. Work from the current and visited slots only.
const qiActivityTypes=[
  ['fish','Câu cá'],['shop','Cửa hàng'],['auction','Đấu giá'],['van_bao','Vạn Bảo Thương Hội'],
  ['bounty','Treo thưởng'],['hunt','Săn bắn'],['mine','Đào khoáng'],['gather','Thu hái'],
  ['luyen_che','Luyện chế'],['tu_luyen','Tu luyện'],['travel','Đi lại'],
  ['nghi_chan','Nghỉ ngơi và trị thương'],['tham_hiem','Thám hiểm'],['su_vu','Việc cần làm'],
  ['mua_ban','Mua bán'],['sect','Tông vụ'],['people','Nhân mạch'],
  ['cong_hien','Cống hiến'],['other','Dịch vụ khác'],
  ['event','Mọi sự kiện'],['su_kien','Sự kiện tại chỗ'],['overlay','Sự kiện trên bản đồ'],
  ['the_cuc','Sự kiện thế cục'],['fight','Chiến đấu'],['realm','Bí cảnh'],
  ['break','Đột phá'],['danger','Nguy hiểm'],['chance','Cơ duyên'],
  ['fortune','Kỳ vận'],['karma','Nhân quả']
];
const qiTypesByKind={chien_dau:'fight',cua_hang:'shop',bi_canh:'realm',tong_mon:'sect',dot_pha:'break',tu_luyen:'tu_luyen'};
const qiTypesByTag={nguy_hiem:'danger',co_duyen:'chance',ky_van:'fortune',nhan_qua:'karma',giao_dich:'mua_ban',van_bao:'van_bao'};
function qiRecordActivity(row,name,groups){
  if(!name||/[{}]/.test(name))return;
  let tags=row.activities.get(name);
  if(!tags)row.activities.set(name,tags=new Set());
  for(const k of groups)if(k){tags.add(k);row.groups.add(k)}
}
function qiReadActivities(ctx,L,row){
  const {slot}=row;
  // Evaluate public activity choices in a read-only destination context.
  // Omit hidden events and unresolved or locked choices. No encounter rolls.
  const view={...ctx,noi:slot,enc:undefined,run:{...ctx.run,viTri:slot,oNoi:slot,subPlace:undefined,active:undefined}};
  for(const a of L.placeActivities(view,slot)){
    const e=ctx.content.encounters.get(a.id);
    if(!e||a.lockedReason||e.an||e.mat_bi&&!ctx.run.noiChon[slot]?.daLo)continue;
    const id=e.id,tags=[];
    if(a.loai!=='tien_ich')tags.push('event',a.loai);
    else{
      const group=a.group||e.nhom||'khac';
      tags.push(({dao_lu:'people',nhan_mach:'people',di_lai:'travel',the_luc:'sect',khac:'other'})[group]||group);
    }
    tags.push(qiTypesByKind[e.kind]);
    for(const t of e.tags?.tinh_chat||[])tags.push(qiTypesByTag[t]);
    if(e.dau_gia||/^ev\.(dau_gia_|festival_auction)/.test(id))tags.push('auction');
    if(e.ke_hang)tags.push('shop');
    if(id==='ev.bang_treo_thuong'||e.treo_thuong)tags.push('bounty');
    if(id==='ev.san_yeu'||id==='ev.san_yeu_thu'||id==='ev.vt_pl_san_da_thue')tags.push('hunt');
    if(['ev.km_dao_khoang','ev.hd_dao_quang_mach','ev.tm_khoang_mach'].includes(id))tags.push('mine');
    if(['ev.hd_hai_duoc_vien','ev.hd_thu_linh_dien','ev.hd_hai_thuoc_dai','ev.tm_duoc_vien'].includes(id))tags.push('gather');
    if(fishingIds.includes(id))tags.push('fish');
    let name=a.loai==='overlay'?L.describeNode(ctx,ctx.run,slot)?.ten:e.ten;
    if(name?.includes('{'))name=safe('tên hoạt động',()=>tt.core['kernel/text'].interpolate(view,name),'');
    qiRecordActivity(row,name?.trim(),tags);
  }
}
const qiPlaceListeners=new Set();
const qiWatchPlaces=fn=>{qiPlaceListeners.add(fn);return ()=>qiPlaceListeners.delete(fn)};
const qiPlaceState=()=>qiPlaceVersion;
const qiPlaceMaps=new WeakSet();
let qiPlaceVersion=0,qiLife,qiPlaces,qiLoadTimer,qiPendingMap,qiOpenPanels=0,qiActivityPanels=0;
// A rating floor and an optional upper cutoff are independent of the
// activity operator. Exclusions always win, even in "any" mode.
const qiRatingChoices=[1,2,3,4,5].map(n=>[n,n===5?'Chỉ 5★':n+'★ trở lên']);
const qiRules={rating:new Map(),activity:new Map(),event:new Map()};
let qiRequireAll=true,qiShown=null,qiResults=[];
function qiClearRules(){
  for(const m of Object.values(qiRules))m.clear();
  qiRequireAll=true;
}
function qiFiltering(){return !!(qiRules.rating.size||qiRules.activity.size||qiRules.event.size)}
function qiNeedsIndex(){return qiRules.event.size>0||[...qiRules.activity.keys()].some(k=>k!=='fish')}
function qiMatches(r){
  if(qiRules.rating.size&&!r.stars)return false;
  for(const [n,sign] of qiRules.rating)if((r.stars>=n)!==(sign===1))return false;
  let positives=0,hits=0;
  for(const [kind,values] of [['activity',r.groups],['event',r.activities]]){
    for(const [key,sign] of qiRules[kind]){
      const hit=values.has(key);
      if(sign<0){if(hit)return false}
      else{positives++;if(hit)hits++}
    }
  }
  return !positives||(qiRequireAll?hits===positives:hits>0);
}
function qiChoosePlaceRule(kind,key,sign){
  const rules=qiRules[kind];
  if(rules.get(key)===sign)rules.delete(key);
  else{
    // A new bound replaces the previous bound on its side or an
    // incompatible opposite bound. E.g. include 3+ and exclude 5 = 3–4.
    if(kind==='rating')for(const [k,s] of rules){
      if(s===sign||(sign===1?k<=key:k>=key))rules.delete(k);
    }
    rules.set(key,sign);
  }
  if(!qiFiltering())qiRequireAll=true;
  qiFilterRows();qiQueueActivities();
}
function qiMapMatches(run){return qiShown&&run&&!run.realmTrip&&!run.ketThuc?qiShown:null}
function qiNotifyPlaces(){
  qiPlaceVersion++;
  for(const fn of qiPlaceListeners)fn();
}
function qiFilterRows(){
  const map=tt.map,ui=tt.hud.getState(),limit=ui.mapView.nodeLimit;
  const rows=qiPlaces?.rows||[];
  // During an activity refresh keep the previous map visible, restricted
  // to still-known locations. The panel reports progress until it is ready.
  if(qiNeedsIndex()&&qiPlaces?.done<rows.length){
    const old=new Set(qiResults.map(r=>r.slot));
    qiResults=rows.filter(r=>old.has(r.slot));
  }else qiResults=rows.filter(qiMatches);
  const shown=limit?qiResults.slice(0,limit):qiResults;
  const was=qiShown;
  qiShown=qiFiltering()&&qiPlaces?new Set(shown.map(r=>r.slot)):null;
  if(qiShown||was){
    if(map){
      map.diaDanhCache=undefined;
      const hovered=ui.hover?.slot?.id;
      if(qiShown&&hovered&&!qiShown.has(hovered))tt.hud.setState({hover:null});
      map.requestRender();
    }
  }
  qiNotifyPlaces();
}
function qiPlaceData(ctx,L){
  const run=ctx.run,known=new Set(run.daKhamPha);
  known.add(run.viTri);
  const rows=[],here=ctx.world.slot(run.viTri);
  for(const slot of known){
    if(!slot||!ctx.world.slotById.has(slot))continue;
    const pt=ctx.world.slot(slot);
    const rating=safe('xếp hạng địa điểm',()=>qiKnownCave(ctx,L,slot));
    const name=safe('tên địa điểm',()=>L.tenNoi(ctx,run,slot))||ctx.world.info(slot).ten;
    const row={slot,name,stars:rating?.stars||0,d:Math.hypot(here.x-pt.x,here.y-pt.y),groups:new Set(),activities:new Map()};
    for(const f of fishingHere(ctx,L,slot))qiRecordActivity(row,f.ten,['fish']);
    rows.push(row);
  }
  rows.sort((a,b)=>a.d-b.d);
  return {rows,done:0};
}
// Build names in small batches outside the map draw loop. A new snapshot
// cancels unfinished work. Results contain plain strings and sets only.
function qiQueueActivities(){
  if(qiLoadTimer||!qiPlaces||qiPlaces.done>=qiPlaces.rows.length)return;
  if(!qiActivityPanels&&!qiNeedsIndex())return;
  const batch=qiPlaces;
  qiLoadTimer=setTimeout(()=>{
    qiLoadTimer=null;
    if(batch!==qiPlaces||batch.run!==tt.state().run)return;
    const end=performance.now()+9,before=batch.done;
    safe('hoạt động trên bản đồ',()=>read((ctx,L)=>{
      do{
        const row=batch.rows[batch.done++];
        safe('danh sách hoạt động',()=>qiReadActivities(ctx,L,row));
      }while(batch.done<batch.rows.length&&performance.now()<end);
    }));
    if(batch.done===before)return;
    if(batch.done>=batch.rows.length)qiFilterRows();
    else qiQueueActivities();
  },0);
}
function qiRefreshPlaces(){
  clearTimeout(qiPendingMap);qiPendingMap=null;
  const run=tt.state().run;
  const life=run&&!run.ketThuc?visitKey(run):null;
  if(life!==qiLife||run?.realmTrip){
    qiLife=life;qiClearRules();qiPlaces=null;
    if(qiShown)qiFilterRows();
  }
  if(!life||run.realmTrip||(!qiOpenPanels&&!qiFiltering()))return;
  if(qiPlaces?.run!==run){
    clearTimeout(qiLoadTimer);qiLoadTimer=null;
    qiPlaces=read(qiPlaceData);
    if(qiPlaces)qiPlaces.run=run;
  }
  qiFilterRows();qiQueueActivities();
}
function qiFocusPlace(slot){
  const map=tt.map,run=tt.state().run;
  if(!qiMapMatches(run)?.has(slot)||!(run.viTri===slot||run.daKhamPha.includes(slot)))return;
  const w=tt.game.env.world,pt=w.slot(slot),cam=map.cam;
  tt.hud.getState().dongPanel('banDo');
  cam.focusAt(pt.x,pt.y,cam.width/2,cam.height*.53,Math.max(cam.scale,2.2));
  tt.hud.setState({hover:{slot:pt,diaDanh:pt.dia_danh?w.diaDanh(pt.dia_danh):undefined}});
  map.requestRender();
}
// Apply the same mask to the map's node and label passes. The native
// renderer handles home, routes, quest pins and the player independently.
function qiConnectPlaceMap(map){
  if(!map||qiPlaceMaps.has(map))return;
  const nodes=map.nodes,nearest=nodes?.nearestNodes,marks=map.nodeMarks,update=nodes?.update;
  if(typeof nearest!=='function'||typeof marks!=='function'||typeof update!=='function')return;
  qiPlaceMaps.add(map);
  nodes.nearestNodes=function(run,limit){
    return qiMapMatches(run)||nearest.apply(this,arguments);
  };
  let items,mask;
  map.nodeMarks=function(){
    const data=marks.apply(this,arguments);
    if(!qiMapMatches(this.game.state.run))return data;
    if(items!==this.labels.items){
      items=this.labels.items;
      mask=new Set(items.filter(i=>i.style?.mark&&i.diaDanh).map(i=>i.diaDanh.id));
    }
    // Suppress duplicate place symbols printed under the interactive
    // markers. Leave region, river and lake names alone.
    return {...data,diaDanh:mask};
  };
  nodes.update=function(cam,run){
    const result=update.apply(this,arguments),shown=qiMapMatches(run);
    if(shown)safe('dấu nơi đã đến',()=>{
      const drawn=new Set(this.visibleNodes.map(p=>p.slot));
      for(const slot of shown){
        if(drawn.has(slot)||!this.world.slotById.has(slot))continue;
        const pt=this.world.slot(slot),[sx,sy]=cam.worldToScreen(pt.x,pt.y);
        if(sx<0||sy<0||sx>cam.width||sy>cam.height||map.trongMay(pt.x,pt.y))continue;
        // A visited wilderness site may lack a native node. Give it a
        // display-only marker and a normal tap target, never a save entry.
        this.g.circle(sx,sy,8).fill(0x205b49).stroke({width:1.5,color:0xffedb4});
        this.g.poly([sx,sy-5,sx+3.8,sy,sx,sy+5,sx-3.8,sy]).fill(0xffedb4);
        this.visibleNodes.push({slot,sx,sy});
      }
    });
    return result;
  };
}
function QiPlaceFilters({nearby,label}){
  const R=tt.React,h=R.createElement;
  R.useSyncExternalStore(qiWatchPlaces,qiPlaceState);
  const [open,setOpen]=R.useState(''),[query,setQuery]=R.useState('');
  R.useLayoutEffect(()=>{
    qiOpenPanels++;
    safe('tải bộ lọc bản đồ',()=>{qiConnectPlaceMap(tt.map);qiRefreshPlaces()});
    return ()=>{qiOpenPanels--};
  },[]);
  R.useLayoutEffect(()=>{
    if(open!=='activity'&&open!=='event')return;
    qiActivityPanels++;
    qiQueueActivities();
    return ()=>{qiActivityPanels--};
  },[open]);
  const active=qiFiltering(),rows=qiPlaces?.rows||[];
  const busy=!!qiPlaces&&qiPlaces.done<rows.length;
  const choices=R.useMemo(()=>{
    const counts={activity:new Map(),event:new Map(),rating:new Map()};
    const add=(m,k)=>m.set(k,(m.get(k)||0)+1);
    for(const r of rows){
      for(const [n] of qiRatingChoices)if(r.stars>=n)add(counts.rating,n);
      for(const g of r.groups)add(counts.activity,g);
      for(const name of r.activities.keys())add(counts.event,name);
    }
    return counts;
  },[qiPlaces,busy]);
  const names=new Set([...choices.event.keys(),...qiRules.event.keys()]);
  const options={rating:qiRatingChoices,
    activity:qiActivityTypes.filter(([k])=>k&&(k==='fish'||qiRules.activity.has(k)||choices.activity.has(k))),
    event:[...names].sort((a,b)=>a.localeCompare(b,'vi-VN')).map(n=>[n,n])};
  const titles={rating:'Hạng động phủ',activity:'Hoạt động',event:'Sự kiện và dịch vụ'};
  const toggle=key=>{setOpen(open===key?'':key);setQuery('')};
  const button=(key,cls)=>h('button',{type:'button',className:'qi-chooser '+cls,
    'aria-expanded':open===key,onClick:()=>toggle(key)},
    h('span',null,titles[key]),qiRules[key].size>0&&h('b',null,qiRules[key].size));
  const chips=[];
  let inc=0;
  for(const kind of ['rating','activity','event'])for(const [key,sign] of qiRules[kind]){
    if(kind!=='rating'&&sign>0)inc++;
    const name=options[kind].find(a=>a[0]===key)?.[1]||key;
    const action=sign===1?'Chọn':'Loại';
    chips.push(h('button',{key:kind+':'+key,type:'button',className:'qi-rule '+(sign===1?'qi-yes':'qi-no'),
      'aria-label':'Bỏ điều kiện '+action.toLowerCase()+' '+name,onClick:()=>qiChoosePlaceRule(kind,key,sign)},
      sign===1?'✓ ':'✕ ',name));
  }
  const choice=([key,name])=>{
    const polarity=(sign,action)=>h('button',{type:'button',className:sign===1?'qi-yes':'qi-no',
      'aria-label':action+' '+name,'aria-pressed':qiRules[open].get(key)===sign,
      onClick:()=>qiChoosePlaceRule(open,key,sign)},sign===1?'✓':'✕');
    return h('div',{className:'qi-pick-row',key},
      h('span',null,name),h('small',null,choices[open].get(key)||0),
      polarity(1,'Chọn'),polarity(-1,'Loại'));
  };
  const loading=busy&&qiNeedsIndex(),found=qiShown?.size||0;
  const status=loading?'Đang kiểm tra hoạt động…':!found?'Không có nơi phù hợp':found===qiResults.length?
    found+' nơi phù hợp':found+' nơi gần nhất trong số '+qiResults.length;
  const search=open==='event'&&(options.event.length>8||!!query);
  const filtered=open&&options[open].filter(([,name])=>!search||qiNorm(name).includes(qiNorm(query.trim())));
  const reset=()=>{qiClearRules();setQuery('');setOpen('');qiFilterRows()};
  return h('div',{className:'qi-place-filters'},
    h('div',{className:'qi-place-top'},h('div',{className:'qi-nearby'},label,nearby),
      button('rating','qi-min-stars'),button('activity','qi-activity'),button('event','qi-place-event')),
    open&&h('div',{className:'qi-picker',key:open},
      h('div',{className:'qi-pick-info'},h('span',null,
        h('b',{className:'qi-yes'},'✓ Chọn'),'   ',h('b',{className:'qi-no'},'✕ Loại')),
        h('small',{role:'status'},active?(loading?'…':status):rows.length+' nơi đã đến'),
        h('button',{type:'button',onClick:()=>toggle(open)},'Xong')),
      search&&h('input',{type:'search',value:query,'aria-label':'Tìm sự kiện hoặc dịch vụ',placeholder:'Tìm sự kiện hoặc dịch vụ',onChange:e=>setQuery(e.target.value)}),
      open!=='rating'&&busy?h('div',{className:'qi-pick-list'},
        open==='activity'&&choice(['fish','Câu cá']),
        h('div',{className:'qi-checking',role:'status'},'Đang kiểm tra các nơi đã đến…')):
        h('div',{className:'qi-pick-list'},filtered.length?filtered.map(choice):
          h('div',{className:'qi-checking'},search&&query?'Không tìm thấy tên phù hợp':'Chưa biết sự kiện hay dịch vụ nào'))),
    active&&h('div',{className:'qi-active-rules'},chips),
    inc>1&&h('div',{className:'qi-match-mode'},'Hoạt động và sự kiện đã chọn',
      ...[true,false].map(flag=>h('button',{key:String(flag),type:'button','aria-pressed':qiRequireAll===flag,
        onClick:()=>{qiRequireAll=flag;qiFilterRows()}},flag?'Tất cả':'Bất kỳ'))),
    h('div',{className:'qi-place-note'},h('span',null,open?'Nơi đã đến · Chạm lại để bỏ chọn.':'Chỉ lọc những nơi đã đến.'),
      active&&h('button',{type:'button',className:'nut-nho qi-place-reset',onClick:reset},'Xóa bộ lọc')),
    active&&(loading||!found?h('div',{className:'qi-no-places',role:'status'},status):
      h('details',{className:'qi-place-results'},
        h('summary',null,status+' · Xem trên bản đồ'),
        h('div',{className:'qi-place-list'},qiResults.slice(0,found).map(r=>
          h('button',{key:r.slot,type:'button','data-qi-slot':r.slot,onClick:()=>qiFocusPlace(r.slot)},
            h('span',null,r.name),r.stars>0&&h('b',null,r.stars+'★')))))));
}
function qiSetupPlaceFilters(handle){
  const path='hud/MapPanel',R=tt.React;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names.includes('LayerPanel')))return;
  handle.patch(path,'LayerPanel',base=>function(){
    const panel=base.apply(this,arguments);
    if(!live||!panel||!tt.state().run||tt.state().run.realmTrip)return panel;
    return safe('bộ lọc bản đồ',()=>{
      const all=panel.props.children;
      if(!Array.isArray(all))return panel;
      const limit=String(tt.hud.getState().mapView.nodeLimit);
      const group=all.find(el=>Array.isArray(el?.props?.children)&&el.props.children.some(
        child=>child?.props?.value===limit&&Array.isArray(child.props.options)));
      if(!group)return panel;
      const [label,nearby,...other]=group.props.children;
      if(!nearby?.props?.options)return panel;
      const filter=R.createElement(QiPlaceFilters,{nearby,label});
      const copy=R.cloneElement(group,{},filter,...other);
      return R.cloneElement(panel,{},...all.map(el=>el===group?copy:el));
    },panel);
  });
}
function qiStartPlaceFilters(){
  qiConnectPlaceMap(tt.map);
  let last=tt.state().run;
  tt.subscribe(()=>{
    const run=tt.state().run;
    if(run===last)return;
    last=run;
    if(!run||run.ketThuc||run.realmTrip||qiLife!==visitKey(run)){
      qiPlaces=null;
      safe('đặt lại bộ lọc bản đồ',qiRefreshPlaces);
    }else if(qiFiltering()||qiOpenPanels){
      clearTimeout(qiPendingMap);
      qiPendingMap=setTimeout(()=>safe('cập nhật bộ lọc bản đồ',qiRefreshPlaces),80);
    }else qiPlaces=null;
  });
  tt.hud.subscribe((state,prev)=>{
    if(state.mapView?.nodeLimit!==prev?.mapView?.nodeLimit&&qiFiltering())
      safe('giới hạn kết quả bản đồ',qiFilterRows);
  });
}

// Use the live seclusion form, including collapsed sections. Never assume a
// pill is selected just because it is in the pouch. Keep the native form
// responsible for all selections, limits, warnings and starting meditation.
function qiRetreatInputs(rows,items) {
  const choices=new Map();
  let clock,at;
  function visit(el,key,index){
    if(Array.isArray(el)){for(const x of el)visit(x,key,index);return}
    const p=el?.props;
    if(!p)return;
    if(Array.isArray(p.milestones)&&typeof p.stepAt==='function'){
      clock=p;at=index;return;
    }
    if(typeof el.key==='string'&&items.has(el.key))key=el.key;
    if(key&&typeof p.onChange==='function'){
      const opt=choices.get(key)||{};
      if(typeof p.checked==='boolean')opt.check=p;
      if(Number.isFinite(p.value)&&Number.isFinite(p.max))opt.count=p;
      choices.set(key,opt);
    }
    visit(p.children,key,index);
  }
  rows.forEach((el,i)=>visit(el,null,i));
  return {clock,at,choices};
}
function qiRetreatYears(ctx,L,inputs) {
  const years=inputs.clock.value;
  const candidates=L.sitItemsDung||tt.core['progress/be_quan']?.sitItemsDung;
  if(!L.sitItemPlan||!candidates)return years;
  // Refinement occupies the beginning of the session. Pills start only
  // after the last item that actually fits. Use the native packing order.
  const sitItems={};
  for(const [id,opt] of inputs.choices){
    if(opt.check?.checked&&!opt.check.disabled&&L.sitRefineOf?.(ctx.content.items.get(id)))
      sitItems[id]=opt.count?.value??1;
  }
  if(!Object.keys(sitItems).length)return years;
  const available=candidates(ctx,0).filter(it=>sitItems[it.id]);
  const portion=L.sitItemPlan(ctx,{sitItems:available},{sitItems,nextMinorRealm:!!inputs.clock.dim},years);
  return Math.max(0,years-portion.years);
}
// Missing stock must still be visible. Index the base catalogue, then
// augment it with the exact eligible grades shown by the game's controls.
function qiRetreatShelf(ctx,L) {
  const nv=ctx.run.nhanVat,r=nv.canhGioi,base=id=>L.baseItemId(id);
  const pills=new Map(),aids=new Map();
  const include=(it,held)=>{
    const id=it?.id;
    if(!id||(!held&&base(id)!==id))return;
    const use=it.tu_luyen;
    const relief=it.dung?.find(e=>e.pha_binh_canh?.canh_gioi===r)?.pha_binh_canh;
    const speed=use?.toc_do>0&&use.nam>0&&(use.canh_gioi==null||use.canh_gioi===r);
    if(!speed&&!relief)return;
    const map=speed?pills:aids,key=base(id);
    const family=map.get(key)||{key,grades:[]};
    const item={id,name:it.ten,stock:held?nv.tuiDo[id]:0,rate:speed?use.toc_do:relief.phan,span:use?.nam};
    if(held)family.grades.push(item);
    else family.standard=item;
    map.set(key,family);
  };
  for(const it of ctx.content.items.values())include(it,false);
  for(const id of L.danTuLuyenDung(ctx))include(ctx.content.items.get(id),true);
  for(const id of L.breakItemsDung(ctx))include(ctx.content.items.get(id),true);
  const canBreak=typeof L.binhCanhThreshold==='function'&&L.binhCanhThreshold(nv)!==undefined&&!L.peakBottleneckCleared?.(nv);
  const factor=L.danSpeedFactor(L.rawCultivationSpeed(nv,ctx.content));
  return {realm:L.canhGioi(r).ten,pills:[...pills.values()],aids:canBreak?[...aids.values()]:[],factor,limit:L.SO_DAN_BE_QUAN||2};
}
// The active saved slot can lag behind the live board until the next
// switch. Compare the live board to each native preview, including the
// surviving pieces of incomplete presets. Never apply a switch to preview.
function qiCompareSets(ctx,L,score){
  const nv=ctx.run.nhanVat,content=ctx.content,active=L.activeLoadout?.(nv)??0;
  const row=(n,i,skipped=0)=>{
    const board=L.tinhKinhMach(n,content),value=score(n,board);
    return {set:i+1,value,skipped,discord:board.diemNghich||0};
  };
  const current=row(nv,active),others=[];
  if(typeof L.previewLoadout==='function'){
    (L.loadoutsOf?.(nv)||[]).forEach((set,i)=>{
      if(i===active||!set?.pieces?.length)return;
      const option=safe('xem trước bộ '+(i+1)+'',()=>{
        const v=L.previewLoadout(nv,content,i);
        if(!v?.ok||!v.pieces?.length)return {set:i+1,reason:v?.reason||'Không có món nào dùng được'};
        const other={...nv,kinhMach:{...nv.kinhMach,manh:v.pieces,activeLoadout:i}};
        const entry=row(other,i,v.skipped?.length||0);
        if(Number.isFinite(entry.value))return entry;
      });
      others.push(option||{set:i+1,reason:'Không thể xem trước'});
    });
  }
  let best=current;
  for(const s of others){
    if(s.value>best.value+1e-8||(best!==current&&Math.abs(s.value-best.value)<1e-8&&s.skipped<best.skipped))best=s;
  }
  return {current,others,best:best===current?null:best};
}
// Names belong to the slot, not the equipped pieces. The engine may replace
// entire slot records during a switch, so keep our data under this mod's ID.
function qiCleanSetName(value){
  return typeof value==='string'?value.slice(0,24).replace(/[\uD800-\uDFFF]/gu,'')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'')
    .trim().replace(/\s+/g,' '):'';
}
function qiSetName(index,run=tt.state()?.run){
  const names=run?.modData?.[ID]?.setNames;
  return Array.isArray(names)?qiCleanSetName(names[index]):'';
}
function qiSetLabel(number,run){
  const name=qiSetName(number-1,run);
  return 'Bộ '+number+(name?' · '+name:'');
}
function qiEditSetNames(refresh){
  const run=tt.state()?.run,L=tt.core.index;
  if(!live||!run||run.ketThuc)return;
  const slots=L.loadoutsOf(run.nhanVat),active=L.activeLoadout(run.nhanVat);
  const original=slots.map((_,i)=>qiSetName(i,run));
  qiModal('Đổi tên bộ',(root,dialog)=>{
    dialog.classList.add('qi-set-dialog');
    root.className='qi-set-form';
    const fields=original.map((name,i)=>{
      const row=qiNode(root,'label','qi-set-field');
      const title=qiNode(row,'span','', 'Bộ '+(i+1));
      if(i===active)qiNode(title,'small','','Đang dùng');
      const input=qiNode(row,'input');
      input.type='text';input.maxLength=24;input.autocomplete='off';input.spellcheck=false;
      input.value=name;input.placeholder='Bộ '+(i+1);input.dir='auto';
      input.setAttribute('aria-label','Tên bộ '+(i+1));
      input.enterKeyHint=i+1===slots.length?'done':'next';
      input.onkeydown=e=>{
        if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
        e.preventDefault();
        if(i+1<slots.length)fields[i+1].focus();else save.click();
      };
      return input;
    });
    const help=qiNode(root,'div','qi-set-help','Để trống tên để chỉ hiện số bộ. Tên được lưu cùng nhân vật này.');
    help.setAttribute('role','status');
    const buttons=qiNode(root,'div','qi-set-actions');
    qiButton(buttons,'Hủy',()=>dialog.close(),'qi-set-cancel');
    const save=qiButton(buttons,'Lưu tên',()=>{
      if(!dialog.open||save.disabled)return;
      const next=fields.map(f=>qiCleanSetName(f.value));
      if(next.every((name,i)=>name===original[i])){dialog.close();return}
      if(!live||tt.state().run!==run){
        help.textContent='Trạng thái trò chơi đã thay đổi. Đóng cửa sổ này rồi mở lại mục Đổi tên để thử lại.';
        return;
      }
      save.disabled=true;
      const ok=safe('đổi tên bộ',()=>{
        tt.game.modAction(ID,'set_names',{names:next});
        const now=tt.state().run;
        return !!now&&next.every((name,i)=>qiSetName(i,now)===name);
      },false);
      if(ok){dialog.close();refresh(k=>k+1);return}
      save.disabled=false;
      help.textContent='Không lưu được tên. Đóng cửa sổ này rồi thử lại.';
    },'qi-set-save');
  });
}
function qiSetupSetNames(handle){
  const path='hud/screens/character/LoadoutSwitch',R=tt.React,L=tt.core.index,h=R.createElement;
  if(!handle.patchable(path).some(el=>el.path===path&&el.names?.includes('LoadoutSwitch'))||
     !L.loadoutsOf||!L.activeLoadout||typeof handle.addAction!=='function')return;
  handle.addAction('set_names',(ctx,change,data)=>{
    if(!live||ctx.readOnly||!ctx.run||ctx.run.ketThuc||!Array.isArray(change?.names))return 'khong_tick';
    const slots=L.loadoutsOf(ctx.run.nhanVat);
    if(change.names.length!==slots.length||!slots.every((_,i)=>typeof change.names[i]==='string'))return 'khong_tick';
    const next={...data.data()},names=change.names.map(qiCleanSetName);
    if(names.some(Boolean))next.setNames=names;
    else delete next.setNames;
    data.setData(Object.keys(next).length?next:undefined);
    return 'khong_tick';
  });
  handle.patch(path,'LoadoutSwitch',original=>{
    // React.memo components expose their original render function in type.
    const render=typeof original==='function'?original:original?.type;
    if(typeof render!=='function')return props=>h(original,props);
    return function(props){
      const [,refresh]=R.useState(0);
      const ready=R.useSyncExternalStore(watchEstate,()=>live);
      const group=render.apply(this,arguments);
      if(!ready||!group||typeof tt.game.modAction!=='function')return group;
      return safe('tên bộ',()=>{
        const run=tt.state()?.run,parts=group.props?.children,slots=parts?.[0];
        if(!run||run.ketThuc||run.nhanVat!==props.nv||group.props.className!=='km-bo'||
          !Array.isArray(slots)||slots.length!==L.loadoutsOf(props.nv).length||
          !slots.every(el=>el?.props?.children?.type==='button'))return group;
        const named=slots.some((_,i)=>qiSetName(i,run));
        const buttons=slots.map((item,i)=>{
          const name=qiSetName(i,run),button=item.props.children;
          if(!name)return item;
          const label=button.props['aria-label']+' · '+name;
          const b=R.cloneElement(button,{'aria-label':label},
            h('span',{className:'qi-set-index'},button.props.children),
            h('bdi',{className:'qi-set-caption'},name));
          return R.cloneElement(item,{tip:typeof item.props.tip==='string'?name+' · '+item.props.tip:item.props.tip},b);
        });
        const next=R.cloneElement(group,{className:'km-bo qi-set-switch'+(named?' qi-has-names':'')},
          buttons,...parts.slice(1));
        const rename=h('button',{type:'button',className:'km-dan-nut qi-set-rename',
          'aria-label':'Đổi tên bộ','aria-haspopup':'dialog',onKeyDown:e=>e.stopPropagation(),
          onClick:e=>{e.stopPropagation();safe('sửa tên bộ',()=>qiEditSetNames(refresh))}},'Đổi tên');
        return h(R.Fragment,null,next,rename);
      },group);
    };
  });
}

function qiSetCaution(s){
  return (s.skipped?' · '+s.skipped+' món bị bỏ qua':'')+(s.discord?' · '+s.discord+' Điểm nghịch':'');
}
function qiSetDetails(sets,format){
  const h=tt.React.createElement;
  return [sets.current,...sets.others].map(s=>h('div',{key:s.set},
    qiSetLabel(s.set)+(s===sets.current?' (đang dùng)':'')+' · '+(s.reason||format(s.value)+qiSetCaution(s))));
}
function qiRetreatTech(ctx,L) {
  const nv=ctx.run.nhanVat,content=ctx.content,layout=L.tinhKinhMach(nv,content);
  const all=layout.manh.filter(p=>p?.item?.loai==='cong_phap');
  const on=all.filter(p=>p.thong),off=all.filter(p=>!p.thong);
  const active=L.activeLoadout?.(nv)??0;
  const factor=layout.coCongPhapThong?1+L.techniqueSpeedBonus(layout.biDong.toc_do):
    tt.core['balance/cultivation']?.NO_TECHNIQUE_SPEED??.5;
  const sets=safe('seclusion sets',()=>qiCompareSets(ctx,L,n=>L.tocDoTuLuyen(n,content)));
  const best=sets?.best,speed=sets?.current.value;
  const gain=best&&speed>0?(best.value/speed-1)*100:0;
  const faster=best&&qiSetLabel(best.set)+(speed>0?' tu luyện nhanh hơn '+(gain<.1?'<0.1':rounded(gain,1))+'%':' có tốc độ tu luyện cao hơn')+' khi chưa dùng đan'+qiSetCaution(best);
  const full=safe('cultivation limit',()=>L.retreatTargetGain?.(ctx,{untilExhausted:true,autoBreak:[]})===0,false);
  const names=rows=>rows.map(p=>p.item.ten).join(', ');
  const learn=all.filter(p=>L.masteryOf?.(nv,p.item.id)<1);
  return {set:active+1,total:all.length,n:on.length,on:names(on),off:names(off),factor,sets,faster,full,learning:names(learn)};
}

// Breakthrough uses the game's Techniques source. It includes mastery,
// realm scaling, the item bonus cap and difficulty. This line is separate
// from the total chance, which depends on the rest of the player's choices.
function qiBreakthroughSets(ctx,L){
  if(typeof L.nguonTiLe!=='function'||typeof L.previewLoadout!=='function')return;
  const sets=qiCompareSets(ctx,L,nv=>{
    const view={...ctx,run:{...ctx.run,nhanVat:nv},readOnly:true,readCache:new Map()};
    const lines=L.nguonTiLe(view,{dan:[],thieuDot:0});
    return lines?.find(x=>x.ma==='cong_phap')?.gt??0;
  });
  const {current,best,others}=sets;
  if(!others.length)return;
  const h=tt.React.createElement,pct=v=>'+'+rounded(v*100,2)+'%';
  return h('section',{className:'qi-prep','aria-label':'Công pháp hỗ trợ đột phá',key:'qi-break-sets'},
    h('details',{className:'qi-prep-tech','data-ready':!best},
      h('summary',null,h('b',{className:'qi-prep-mark','aria-hidden':true},best?'!':'•'),
        h('span',null,h('strong',null,'Công pháp · '+qiSetLabel(current.set)+' · '+pct(current.value)),
          best&&h('b',{className:'qi-prep-better'},qiSetLabel(best.set)+' cộng '+pct(best.value)+qiSetCaution(best)))),
      h('div',{className:'qi-prep-notes'},...qiSetDetails(sets,pct),
        h('div',null,'Chỉ so sánh phần cộng từ công pháp. Sau khi đổi bộ trong Kinh mạch, hãy xem lại tổng tỉ lệ thành công.'))));
}
function qiSetupBreakthroughSets(handle){
  const path='hud/screens/ManDotPha',R=tt.React;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names?.includes('KhungDotPha')))return;
  handle.patch(path,'KhungDotPha',base=>function(){
    const cache=R.useRef(null),panel=base.apply(this,arguments);
    if(!live||!panel)return panel;
    return safe('breakthrough sets',()=>{
      const box=panel.props.children,parts=box?.props.children;
      if(!Array.isArray(parts))return panel;
      const body=parts.find(x=>x?.props?.className==='hud-popup-than'),rows=body?.props.children;
      if(!Array.isArray(rows))return panel;
      const at=rows.findIndex(x=>x?.props?.id==='chance'||(Array.isArray(x?.props?.rows)&&Number.isFinite(x.props.total)&&x.props.totalLabel));
      if(at<0)return panel;
      const card=read((ctx,L)=>{
        if(cache.current?.run!==ctx.run||cache.current?.content!==ctx.content)
          cache.current={run:ctx.run,content:ctx.content,node:qiBreakthroughSets(ctx,L)};
        return cache.current.node;
      });
      if(!card)return panel;
      const next=rows.slice();
      next.splice(at+1,0,card);
      const modified=R.cloneElement(body,{},...next);
      return R.cloneElement(panel,{},R.cloneElement(box,{},...parts.map(x=>x===body?modified:x)));
    },panel);
  });
}
function qiRetreatCard(ctx,L,input,shelf,tech) {
  const h=tt.React.createElement,choice=id=>input.choices.get(id),checked=it=>!!choice(it.id)?.check?.checked;
  const years=qiRetreatYears(ctx,L,input),total=input.clock.value;
  const pct=x=>rounded(x*100,1)+'%';
  const span=y=>Number.isInteger(y)?y+' năm':duration(y);
  const selected=shelf.pills.flatMap(f=>f.grades.filter(checked));
  const score=d=>d.rate*Math.min(years,d.span*d.stock);
  const rank=(a,b)=>score(b)-score(a)||b.rate-a.rate||b.span-a.span;
  const best=f=>f.grades.slice().sort(rank)[0]||f.standard;
  // Keep the rows in place as a player taps them. Prefer an existing
  // selection to a new suggestion if another mod adds more pill types.
  const list=shelf.pills.filter(best).sort((a,b)=>
    (b.standard||best(b)).rate-(a.standard||best(a)).rate);
  if(list.length>shelf.limit){
    list.sort((a,b)=>Number(b.grades.some(checked))-Number(a.grades.some(checked)));
    list.length=shelf.limit;
  }
  // Missing pill controls must not hide the independent set comparison.
  const known=shelf.pills.every(f=>f.grades.every(it=>choice(it.id)?.check));
  const mark=(ok,partial)=>h('b',{'aria-hidden':true,className:'qi-prep-mark'},ok?'✓':partial?'!':'○');
  const pillRow=f=>{
    const picked=f.grades.filter(checked),rec=best(f);
    const it=picked[0]||rec,ctrl=choice(it.id),holding=it.stock;
    const need=L.pillsTaken(it.span,Number.MAX_SAFE_INTEGER,years);
    const cap=picked.length?Math.min(holding,ctrl.count?.value??1):0;
    const used=Math.min(need,cap),full=used>=need,possible=Math.min(need,holding);
    const cover=span(Math.min(years,used*it.span));
    let text,act;
    if(!holding)text='Chưa có · Cần '+need;
    else if(!used)text='Chưa chọn · '+holding+' trong túi · Cần '+need;
    else if(full)text=used+'/'+need+' viên · Đủ cả đợt';
    else text=used+'/'+need+' viên đã chọn · Đủ cho '+cover;
    if(holding&&holding<need)text+=' · Thiếu '+(need-holding);
    if(!picked.length&&holding&&selected.length<shelf.limit&&!ctrl.check.disabled)
      act=h('button',{type:'button','aria-label':'Chọn '+it.name,onClick:()=>ctrl.check.onChange(true)},'Chọn');
    else if(used&&used<possible&&ctrl.count&&!ctrl.count.disabled)
      act=h('button',{type:'button','aria-label':'Đặt số lượng '+it.name+' là '+possible,onClick:()=>ctrl.count.onChange(possible)},'Chọn '+possible);
    const note=picked.length>1?'Đã chọn nhiều phẩm · Kiểm tra lại mục Đan tu luyện':
      picked.length&&it.id!==rec.id&&score(rec)>score(it)?'Có loại dùng được lâu hơn hoặc giúp tu nhanh hơn · '+rec.name:'';
    return h('div',{key:f.key,className:'qi-prep-row','data-ready':full&&!note,'data-pill':it.id},
      mark(full&&!note,!!used||!holding),
      h('div',null,h('div',{className:'qi-prep-name'},h('strong',null,it.name),
        h('span',null,'+'+pct(it.rate*shelf.factor)+' · '+span(it.span))),
        h('div',{className:'qi-prep-state','aria-live':'polite'},text),note&&h('div',null,note)),act);
  };
  const ok=tech&&tech.n&&tech.n===tech.total&&!tech.faster;
  const technique=tech?h('details',{className:'qi-prep-tech','data-ready':!!ok},
    h('summary',null,mark(ok,true),h('span',null,
      h('strong',null,'Công pháp · '+qiSetLabel(tech.set)),
      h('span',{className:'qi-prep-state'},tech.n?tech.n+'/'+tech.total+' đã nối · '+times(tech.factor)+' tốc độ tu luyện':
        (tech.total?'Chưa nối công pháp nào':'Chưa trang bị công pháp')+' · '+times(tech.factor)+' · Kiểm tra Kinh mạch'),
      tech.faster&&h('b',{className:'qi-prep-better'},tech.faster))),
    h('div',{className:'qi-prep-notes'},
      tech.sets?.others.length>0&&h('div',null,h('b',null,'Tốc độ tu luyện khi chưa dùng đan'),...qiSetDetails(tech.sets,times)),
      tech.on&&h('div',null,h('b',null,'Đã nối · '),tech.on),
      tech.off&&h('div',null,h('b',null,'Chưa nối · '),tech.off),
      tech.learning?h('div',null,h('b',null,'Đang học · '),tech.learning):
      tech.total>0&&typeof L.masteryOf==='function'&&h('div',null,'Đã tinh thông mọi công pháp đang trang bị.'),
      !tech.n?h('div',null,'Nối một công pháp trong Kinh mạch để không bị giảm tốc độ tu luyện.'):
      tech.factor<=1&&h('div',null,'Các công pháp đã nối không tăng tốc độ tu luyện.'),
      tech.faster&&h('div',null,'Vào Kinh mạch đổi bộ trước khi bế quan.'),
      tech.sets?.best?.skipped>0&&h('div',null,'Kết quả đã trừ các mảnh sẽ bị bỏ qua khi đổi bộ.'))):
    h('div',{className:'qi-prep-notes'},'Kiểm tra công pháp trong Kinh mạch.');
  const aids=shelf.aids.flatMap(f=>f.grades.length?f.grades:[f.standard]).filter(Boolean).sort((a,b)=>b.rate-a.rate);
  const enabled=aids.filter(checked);
  const aid=aids.length>0&&h('details',{className:'qi-prep-aid'},
    h('summary',null,h('span',null,'Bình cảnh · ',enabled.length?enabled.map(a=>a.name).join(', ')+' đã chọn':
      (aids.find(a=>a.stock)||aids[0]).name+(aids.some(a=>a.stock)?' trong túi':' còn thiếu'))),
    h('div',{className:'qi-prep-notes'},...aids.map(a=>h('div',{key:a.id},a.name+' · '+pct(a.rate)+' · '+
      (a.stock?a.stock+' trong túi'+(checked(a)?' · Đã chọn':' · Chưa chọn'):'Chưa có'))),
      h('div',null,aids.some(a=>a.stock)?'Không bắt buộc. Chọn riêng từng vật trong mục Phá bình cảnh để tự dùng khi cần.':'Không bắt buộc. Mang theo một trong các vật này để mở mục Phá bình cảnh khi chuẩn bị bế quan.')));
  return h('section',{className:'qi-prep','aria-label':'Trước khi bế quan',key:'qi-prep'},
    h('div',{className:'qi-prep-heading'},h('strong',null,'Trước khi bế quan'),h('span',null,shelf.realm+' · '+span(total))),
    years<total-1e-9&&h('div',{className:'qi-prep-time'},years>1e-9?span(years)+' có thể dùng đan sau khi luyện hóa':'Luyện hóa chiếm trọn đợt bế quan này. Không cần dùng đan.'),
    ...(years>1e-9&&known?list.map(pillRow):[]),
    years>1e-9&&!known&&h('div',{className:'qi-prep-notes'},'Kiểm tra lựa chọn trong mục Đan tu luyện bên dưới.'),
    technique,tech?.full&&tech.faster&&h('div',{className:'qi-prep-notes'},'Tu vi đã đầy. Chỉ tăng tốc độ tu luyện sẽ không tăng tỉ lệ đột phá.'),
    years>1e-9&&aid);
}
// A bottleneck item is distinct from a pill used in the realm breakthrough
// roll. Read the actual effect on this grade, including raw ingredients.
function qiBarrier(it){
  return it?.dung?.find(x=>x.pha_binh_canh)?.pha_binh_canh;
}
function qiBarrierInfo(nv,content,effect){
  const L=tt.core.index,id=L.activeObstacle(nv),name=id&&L.gateObstacle(nv,content)?.ten;
  const obstacle=name||'đạo chướng của ngươi';
  if(!effect)return id?'Tự dùng vật phá bình cảnh có thể khiến '+obstacle+' tan mất mà ngươi không được chọn ngộ.':
    'Tự dùng vật phá bình cảnh có thể khiến đạo chướng tan mất trước khi ngươi được chọn ngộ.';
  const target=L.binhCanhThreshold(nv);
  const done=target>0&&effect.canh_gioi===nv.canhGioi&&(nv.binhCanh??0)+target*effect.phan+1e-9>=target;
  if(id&&done)return 'Có thể mất cơ hội chọn ngộ\nLiều này sẽ phá bình cảnh. Ngươi sẽ không được chọn ngộ từ '+obstacle+'. Muốn giữ cơ hội, chọn Thôi rồi phá đạo chướng trước.';
  if(id)return 'Chỉ phá một phần bình cảnh\nSau khi dùng liều này, '+obstacle+' vẫn còn. Hãy phá đạo chướng trước khi qua ải để được chọn ngộ.';
  return 'Chưa gặp đạo chướng\nNếu gặp đạo chướng, hãy phá chướng trước khi qua ải để được chọn ngộ.';
}
function qiSetupPillWarning(handle){
  const path='hud/dialogs/confirmUseItem';
  if(!handle.patchable(path).some(x=>x.path===path&&x.names?.includes('confirmUseItem')))return;
  handle.patch(path,'confirmUseItem',base=>function(nv,content,it,...rest){
    const effect=live&&qiBarrier(it);
    if(!effect)return base.apply(this,arguments);
    const start=tt.state().run;
    const advice=safe('Dao Obstacle',()=>qiBarrierInfo(nv,content,effect),
      'Kiểm tra đạo chướng trước. Nếu phá bình cảnh ngay, ngươi có thể mất cơ hội chọn ngộ.');
    const hint=qiSaveHistory?.pillHint()||'Hãy lưu trước để còn có thể quay lại.';
    // Only the dialog receives a copy. Preserve the game's effects,
    // checks, quantity and original Use / Never mind controls.
    const shown={...it,mo_ta:[advice,hint,it.mo_ta].filter(Boolean).join('\n\n')};
    const pending=base.call(this,nv,content,shown,...rest);
    requestAnimationFrame(()=>{
      const note=document.querySelector('.hud-man-hoi .hud-popup-than > p:first-child, .hud-man-hoi .hud-xac-nhan > p:first-of-type');
      if(note?.textContent?.startsWith(advice.split('\n')[0]))note.classList.add('qi-pill-confirm');
    });
    return pending.then(async count=>{
      if(!count||!qiSaveHistory)return count;
      return await qiSaveHistory.beforePill(start)?count:null;
    });
  });
}
function qiGuardRetreat(rows,card,guard){
  const {warn,better}=card;
  if(!warn&&!better){guard.current=null;return}
  const R=tt.React,idx=rows.findIndex(row=>Array.isArray(row?.props?.children)&&row.props.children[0]?.props?.variant==='primary');
  if(idx<0)return;
  const buttons=rows[idx].props.children.slice(),accept=buttons[0],submit=accept.props.onClick;
  const start=tt.state().run,key=card.risk;
  if(typeof submit!=='function'||accept.props.disabled)return;
  if(guard.current?.run!==start||guard.current.key!==key)guard.current={run:start,key,asking:false,ok:false};
  const state=guard.current;
  const onClick=async()=>{
    if(state.asking||guard.current!==state||tt.state().run!==start)return;
    if(!state.ok){
      state.asking=true;
      try{
        const title=warn?(better?'Xem lại lựa chọn bế quan':'Tự dùng vật phá bình cảnh?'):'Có bộ giúp tu luyện nhanh hơn';
        const text=[better,warn&&warn+' Để tự quyết định, hãy hủy và bỏ chọn các vật trong mục Phá bình cảnh.'].filter(Boolean).join('\n\n');
        if(!await mod.ui.confirm({title,text,ok:'Tiếp tục'}))return;
      }catch{return}finally{state.asking=false}
      if(guard.current!==state||tt.state().run!==start)return;
      state.ok=true;
    }
    // The native button still handles the lifespan warning and any
    // second tap. The original plan and payer are passed through unchanged.
    return submit();
  };
  buttons[0]=R.cloneElement(accept,{onClick});
  rows[idx]=R.cloneElement(rows[idx],{},...buttons);
  if(warn)rows.splice(idx,0,R.createElement('p',{key:'qi-obstacle',role:'note',className:'chu-do qi-obstacle'},warn));
  if(better)rows.splice(idx,0,R.createElement('p',{key:'qi-faster',role:'note',className:'chu-do qi-faster'},card.alert));
}

function qiSetupRetreat(handle){
  const path='hud/screens/ManBeQuan',R=tt.React;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names?.includes('KhungBeQuan')))return;
  const bridge=safe('automatic funding',()=>qiSetupAutoFund(handle));
  handle.patch(path,'KhungBeQuan',base=>function(){
    const cache=R.useRef(null),ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [pay,choose]=R.useState(null),guard=R.useRef(null);
    const q=ready&&bridge&&safe('sitting rates',()=>read((ctx,L)=>qiFundInfo(ctx,L,'sit')));
    const source=q&&(pay?.site===q.site&&(pay.source==='off'||q.choose)?pay.source:q.source);
    const frame=q?.extra?{q,source}:null;
    let panel;
    if(bridge)bridge.current=frame;
    try{panel=base.apply(this,arguments)}
    finally{if(bridge)bridge.current=null}
    if(!ready||!panel)return panel;
    return safe('seclusion form',()=>{
      const box=panel.props.children,parts=box?.props.children;
      if(!Array.isArray(parts))return panel;
      const body=parts.find(x=>x?.props?.className==='hud-popup-than'),rows=body?.props.children;
      if(!Array.isArray(rows))return panel;
      const card=read((ctx,L)=>{
        const input=qiRetreatInputs(rows,ctx.content.items);
        if(!(input.clock?.value>0))return;
        const nv=ctx.run.nhanVat;
        if(cache.current?.nv!==nv||cache.current?.content!==ctx.content){
          cache.current={nv,content:ctx.content,shelf:safe('pill inventory',()=>qiRetreatShelf(ctx,L),
            {realm:'Bế quan',pills:[],aids:[],limit:0}),tech:safe('technique check',()=>qiRetreatTech(ctx,L))};
        }
        const {shelf,tech}=cache.current;
        const selected=[...input.choices].filter(([id,opt])=>opt.check?.checked&&qiBarrier(ctx.content.items.get(id))).map(([id])=>id);
        const sitting=qiRetreatYears(ctx,L,input)>1e-9;
        const warn=selected.length>0&&sitting&&safe('automatic bottleneck reminder',
          ()=>qiBarrierInfo(nv,ctx.content),'Tự phá bình cảnh có thể khiến ngươi mất cơ hội chọn ngộ từ đạo chướng.');
        const alert=sitting&&tech?.faster&&tech.faster+'.';
        const better=alert&&[alert,tech.full?'Tu vi đã đầy. Chỉ tăng tốc độ tu luyện sẽ không tăng tỉ lệ đột phá.':'',
          'Chọn Thôi, thoát Bế quan rồi vào Kinh mạch để đổi bộ. Chọn Tiếp tục sẽ giữ '+qiSetLabel(tech.set)+'.'].filter(Boolean).join(' ');
        return {at:input.at,node:safe('seclusion details',()=>qiRetreatCard(ctx,L,input,shelf,tech)),warn,alert,better,
          risk:JSON.stringify([selected,input.clock.value,better,warn])};
      });
      if(!card)return panel;
      const next=rows.slice(),plan=frame?.plan;
      const notice=safe('sect reminder',()=>read(ctx=>qiCouncilNote(ctx)));
      if(notice)next.splice(card.at+1,0,notice);
      if(card.node)next.splice(card.at+1,0,card.node);
      if(plan){
        const at=next.findIndex(row=>Array.isArray(row?.props?.children)&&row.props.children[0]?.props?.variant==='primary');
        if(plan.short&&at>=0){
          const buttons=next[at].props.children.slice();
          buttons[0]=R.cloneElement(buttons[0],{disabled:true});
          next[at]=R.cloneElement(next[at],{children:buttons});
        }
        next.splice(card.at+1,0,R.createElement(QiSittingCost,{key:'qi-auto',plan,choose}));
        frame.shown=plan;
      }
      safe('seclusion reminder',()=>qiGuardRetreat(next,card,guard));
      const modified=R.cloneElement(body,{},...next);
      return R.cloneElement(panel,{},R.cloneElement(box,{},...parts.map(x=>x===body?modified:x)));
    },panel);
  });
}

// Always resolve actual storehouses from this run. A treasury, public gate or
// Quiet Room alone never qualifies. The native cave list follows changes of
// leadership and HQ moves and includes personal, clan and sect holdings.
function qiAllCaves(ctx){
  if(!ctx?.run||ctx.run.ketThuc)return [];
  if(!ctx.world)ctx={...tt.game.env,...ctx};
  const L=tt.core.index,run=ctx.run,rows=[],seen=new Set();
  for(const slot of new Set(L.dongPhuCua(ctx))){
    const dp=L.dongPhuTai(ctx,slot);
    if(!dp?.kho||!Array.isArray(dp.linhDien)||seen.has(dp)||seen.has(dp.kho))continue;
    if(ctx.world?.hasSlot&&!ctx.world.hasSlot(slot))continue;
    seen.add(dp);seen.add(dp.kho);
    const name=safe('cave name',()=>L.tenNoi(ctx,run,slot))||run.noiChon?.[slot]?.tenMoi||ctx.world?.info?.(slot)?.ten||slot;
    rows.push({slot,dp,name});
  }
  return rows;
}
// Storage depends on the installed private network, not whether the hero
// could travel right now. Native transmission arrays have no annual upkeep.
// Both endpoints must be in range. A third owned site can relay a link.
function qiCaveGroup(ctx,slot){
  if(!ctx?.run)return [];
  if(!ctx.world)ctx={...tt.game.env,...ctx};
  const all=qiAllCaves(ctx),home=all.find(c=>c.slot===slot);
  if(!home)return [];
  if(all.length<2||!ctx.world)return [home];
  const L=tt.core.index,W=ctx.world,T=tt.core['world/teleport'];
  const ranks=T?.TELEPORT_RANKS||['hoang','huyen','dia'];
  const rank=c=>safe('transmission access',()=>{
    // An installed cave array is mandatory at both endpoints and every
    // relay. A headquarters gate can never replace or upgrade a cave disk.
    const s=c.slot,level=ranks.indexOf(c.dp.truyenTong?.pham);
    if(level<0||level>2)return -1;
    if(W.slot(s).an||L.conDong?.(ctx,ctx.run,s)>0||L.siegeAt?.(ctx,s)||
       T?.seatGateHooks?.blocked?.(ctx,s)||T?.__modPrivate?.hostileArray?.(ctx,s))return -1;
    return level;
  },-1);
  const first=rank(home);
  if(first<0)return [home];
  const group=[home],power=new Map([[home,first]]);
  for(const c of all)if(c!==home){
    const level=rank(c);
    if(level>=0)power.set(c,level);
  }
  function connected(a,b){
    const level=Math.min(power.get(a),power.get(b));
    if(level===2)return true;
    if(level===1)return W.tho(a.slot)===W.tho(b.slot);
    return level===0&&W.distance(a.slot,b.slot)<=400;
  }
  const pending=new Set(power.keys());pending.delete(home);
  for(const src of group){
    for(const dst of pending)if(safe('transmission range',()=>connected(src,dst),false)){
      group.push(dst);pending.delete(dst);
    }
    if(!pending.size)break;
  }
  return group;
}

// The combined store is a view only. Every move targets real cave stacks
// through the game's transfer functions. No references are shared in saves.
function qiStorageGroup(ctx){
  const {run}=ctx,slot=run.viTri;
  const group=qiCaveGroup(ctx,slot);
  if(!group||group.length<2||group[0].slot!==slot)return;
  const stores=new Set(),slots=new Set();
  for(const x of group){
    if(!x.dp?.kho||stores.has(x.dp.kho)||slots.has(x.slot)||
       tt.core.index.dongPhuTai(ctx,x.slot)!==x.dp)return;
    stores.add(x.dp.kho);slots.add(x.slot);
  }
  return group;
}
function qiStorageKey(run,group){
  return JSON.stringify(group.map(x=>[x.slot,qiReserveKey(run,x.dp,x.slot)]));
}
function qiStoreTarget(group,id){
  const L=tt.core.index;
  return group.find(x=>x.dp.kho[id]>0)||group.find(x=>L.khoConCho(x.dp,id));
}
function qiStorageFree(run,x,id){
  const n=x.dp.kho[id]||0;
  return n>0?Math.max(0,n-qiReserveCount(run,x.dp,id,x.slot)):0;
}
function qiPouchLoose(ctx,id){
  const nv=ctx.run.nhanVat;
  return (nv.tuiDo[id]||0)-Object.values(nv.trangBi||{}).filter(k=>k===id).length-
    nv.kinhMach.manh.filter(x=>x.item===id).length;
}
function qiStorageMove(ctx,q){
  const {run,content}=ctx,L=tt.core.index,nv=run.nhanVat,wait=run.active?.waiting;
  const stale='Kho đã thay đổi. Kiểm tra lại các động phủ liên kết.';
  if(wait?.kind!=='kho_do'||wait.data?.store==='sect'||run.dev?.infinite)return stale;
  const group=qiStorageGroup(ctx);
  if(!group||qiStorageKey(run,group)!==q.key)return stale;
  const storing=q.dir==='in',bulk=q.qty===undefined;
  if((!storing&&q.dir!=='out')||!Array.isArray(q.ids)||(!bulk&&
    (q.ids.length!==1||!Number.isSafeInteger(q.qty)||q.qty<1)))return stale;
  const skip=storing&&bulk?new Set(L.loadoutItemIds(nv)):null;
  let moved=0,blocked=0,why;
  function move(id){
    if(typeof id!=='string'||!content.items.has(id)||L.isItemLocked(nv,id)||skip?.has(id))return 'Vật phẩm được bảo vệ.';
    if(storing){
      const source=qiPouchLoose(ctx,id),n=bulk?source:q.qty;
      if(!Number.isSafeInteger(n)||n<1||n>source)return stale;
      const target=qiStoreTarget(group,id);
      if(!target)return 'Kho liên kết đã đầy.';
      if(L.vatSeMat(nv,content,id,n)?.ids?.length)return 'Lấy hết đồ trong vật chứa ra trước.';
      if(!Number.isSafeInteger((target.dp.kho[id]||0)+n))return stale;
      return L.depositToStorage(ctx,target.dp.kho,L.khoSucChua(target.dp),id,n);
    }
    const available=group.map(x=>qiStorageFree(run,x,id));
    const count=available.reduce((a,b)=>a+b,0);
    let n=bulk?count:q.qty;
    if(!Number.isSafeInteger(n)||n<1||n>count||!Number.isSafeInteger((nv.tuiDo[id]||0)+n))return stale;
    if(!L.conCho(nv,content,id))return 'Túi đã đầy.';
    for(let i=0;n>0&&i<group.length;i++){
      const part=Math.min(n,available[i]);
      if(!part)continue;
      const error=L.withdrawFromStorage(ctx,group[i].dp.kho,id,part);
      if(error)return error;
      n-=part;
    }
  }
  for(const id of new Set(q.ids)){
    const problem=move(id);
    if(problem){blocked++;why??=problem}else moved++;
  }
  return blocked?(moved?moved+' đã chuyển · '+blocked+' bỏ qua':why):'';
}
function qiSetupSharedStorage(handle){
  const path='hud/screens/ManDongPhu',R=tt.React,h=R.createElement,L=tt.core.index;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names?.includes('StorageModal'))||
     !['depositToStorage','withdrawFromStorage','loadoutItemIds','isItemLocked','vatSeMat',
       'khoSucChua','khoConCho','conCho'].every(k=>typeof L[k]==='function'))return;
  let result;
  handle.addAction('linked_storage',(ctx,q)=>{
    if(live&&q&&!ctx.readOnly&&ctx.run&&!ctx.run.ketThuc)result=qiStorageMove(ctx,q);
    return 'khong_tick';
  });
  handle.patch(path,'StorageModal',base=>function(props,...args){
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [here,setHere]=R.useState(false),[message,report]=R.useState('');
    const run=props?.run;
    const view=ready&&run&&props.store&&safe('linked storage',()=>{
      const ctx={...tt.game.env,run,content:tt.content};
      if(run.dev?.infinite||L.dongPhuTai(ctx,run.viTri)?.kho!==props.store)return;
      const group=qiStorageGroup(ctx);
      if(!group)return;
      const key=qiStorageKey(run,group);
      if(here)return {group,key};
      const store={},free={};
      let capacity=0,used=0;
      for(const x of group){
        capacity+=L.khoSucChua(x.dp);
        used+=Object.keys(x.dp.kho).length;
        for(const [id,n] of Object.entries(x.dp.kho)){
          store[id]=(store[id]||0)+n;
          free[id]=(free[id]||0)+qiStorageFree(run,x,id);
        }
      }
      function send(dir,ids,qty){
        result=undefined;
        safe('linked transfer',()=>tt.game.modAction(ID,'linked_storage',{key,dir,ids,qty}));
        report(result??'Kiểm tra túi và kho trước khi thử lại.');
      }
      const combined={...props,store,capacity,extra:null,intro:null,
        hasRoom:id=>!!qiStoreTarget(group,id),
        onStore:(id,n)=>send('in',[id],n),onTake:(id,n)=>send('out',[id],n),
        onMoveAll:(dir,ids)=>send(dir,ids)};
      return {group,key,combined,free,used,capacity};
    });
    const panel=base.call(this,view?.combined||props,...args);
    if(!view||!panel)return panel;
    return safe('linked storage controls',()=>{
      const {group,free,capacity,used}=view;
      const pick=(local,label)=>h('button',{type:'button','aria-pressed':here===local,
        onClick:()=>{setHere(local);report('')}},label);
      const notice=h('div',{className:'qi-shared'},
        h('div',{role:'group','aria-label':'Xem kho đồ'},pick(false,'Liên kết · '+group.length),pick(true,'Tại đây')),
        h('details',null,h('summary',null,here?'Kho tại đây':used+' / '+capacity+' ô'),
          h('div',{className:'qi-shared-sites'},
            ...group.map((x,i)=>h('div',{key:x.slot},(i?'':'Tại đây · ')+x.name+' · '+
              Object.keys(x.dp.kho).length+' / '+L.khoSucChua(x.dp)+(qiKeepOne(run,x.dp,x.slot)?' · Giữ 1 hạt mỗi loại':''))),
            h('div',null,'Ưu tiên lấy từ kho tại đây. Khi cất, gộp vào chồng cùng loại trước rồi dùng ô trống đầu tiên. Chọn “Tại đây” để nâng cấp và dự trữ hạt giống.'))),
        message&&h('small',{role:'status'},message));
      if(here)return R.cloneElement(panel,{notice,intro:null});
      const tabs=panel.props.tabs.map(tab=>{
        const take=tab.key==='kho',blocked=new Set();
        const entries=tab.entries.map(e=>{
          const id=e.key,limit=take?free[id]:e.maxQty;
          const reason=e.locked?'Vật phẩm đã khóa':e.lockedReason||(!limit?(take?'Để dành hạt giống để trồng':'Không khả dụng'):undefined);
          if(reason)blocked.add(id);
          const dest=take?null:qiStoreTarget(group,id);
          const lines=take?group.filter(x=>x.dp.kho[id]>0).map(x=>x.name+' ×'+x.dp.kho[id]+
            (qiReserveCount(run,x.dp,id,x.slot)?' · Giữ lại 1 hạt':'')):dest?['Cất tại '+dest.name]:[];
          return {...e,maxQty:limit,lockedReason:reason,qiLocations:lines};
        });
        function filterButtons(el){
          if(!R.isValidElement(el))return el;
          if(Array.isArray(el.props.ids))return R.cloneElement(el,{ids:el.props.ids.filter(id=>!blocked.has(id))});
          if(el.type===R.Fragment)return R.cloneElement(el,{},R.Children.map(el.props.children,filterButtons));
          return el;
        }
        return {...tab,entries,maxLabel:'Tối đa',footerStart:tab.footerStart&&((filter)=>filterButtons(tab.footerStart(filter)))};
      });
      const renderInfo=e=>h(R.Fragment,null,e.qiLocations?.length>0&&
        h('div',{className:'qi-shared-detail'},e.qiLocations.join(' • ')),panel.props.renderInfo(e));
      return R.cloneElement(panel,{tabs,notice,headerActions:null,renderInfo});
    },panel);
  });
}

// One order per character. Local targets remain available as a separate plan.
// Storage access, unlike target accounting, always depends on a live route.
function qiWholeKey(r){
  return JSON.stringify(['fields',r.banDo,r.seed,r.kiep,r.xuatPhat,r.namBatDau]);
}
function qiWhole(r){
  const plan=orders.get(qiWholeKey(r));
  return plan?.unified?plan:null;
}
function qiTends(r,{slot,dp}){
  return dp.seatTier!==undefined?!!dp.tended:!!orders.get(orderKey(r,slot,dp))?.personal;
}
function qiFieldSwitch(run,rows,checked){
  const key=qiWholeKey(run),changes={unified:checked,started:true};
  if(checked&&!orders.get(key)?.started){
    // Combining an identical target twice would double the requested total.
    const counts=new Map(),rank=new Set();
    for(const {slot,dp} of rows){
      const k=orderKey(run,slot,dp),plan=orders.get(k);
      for(const id of qiPriority(k))rank.add(id);
      if(plan?.cropMode!=='stock')continue;
      for(const {id,count} of plan.targets)counts.set(id,Math.max(count,counts.get(id)||0));
    }
    changes.targets=Array.from(counts,([id,count])=>({id,count}));
    changes.priority=[...rank];
  }
  editOrder(key,changes);
}
function qiFieldView(run,rows){
  const kho={},linhDien=[];
  for(const {dp} of rows){
    for(const [id,n] of Object.entries(dp.kho))if(n>0)kho[id]=(kho[id]||0)+n;
    linhDien.push(...dp.linhDien);
  }
  return {kho,linhDien,tended:rows.some(row=>qiTends(run,row)),locations:rows};
}
function qiBedOrders(ctx,frames,manualSlot){
  const L=tt.core.index,r=ctx.run,now=r.nam,unit=qiCropYield();
  if(!live||ctx.readOnly||r.ketThuc||r.realmTrip||unit<2||!Number.isFinite(now))return 0;
  const shared=qiWhole(r),manual=!!manualSlot;
  const rows=qiAllCaves(ctx);
  if(!rows.length||manual&&!rows.some(c=>c.slot===manualSlot))return 0;
  const entries=rows.map(c=>{
    const {slot,dp}=c,local=orders.get(orderKey(r,slot,dp));
    const plan=shared||local,limit=L.fieldBeds(dp),tend=qiTends(r,c);
    const active=tend&&(!!shared||!manual||slot===manualSlot);
    const goals=plan?.cropMode==='stock'?plan.targets.filter(t=>L.canSow(ctx.content.items.get(t.id))):[];
    return {...c,limit,active,goals,kho:{...dp.kho},beds:dp.linhDien.slice(),renewed:[],changes:0,harvest:0,spent:0};
  });
  if(!entries.some(c=>c.active))return 0;
  const bySlot=new Map(entries.map(c=>[c.slot,c]));
  const peers=c=>c.peers??(c.peers=qiCaveGroup(ctx,c.slot).map(x=>bySlot.get(x.slot)).filter(Boolean));
  const canStore=(c,id)=>L.khoConCho({...c.dp,kho:c.kho},id);
  function add(c,id,n){
    const next=(c.kho[id]||0)+n;
    if(next<0||!Number.isSafeInteger(next))throw Error('Số hạt giống không hợp lệ');
    if(next)c.kho[id]=next;else delete c.kho[id];
    c.spent++;
  }
  function crop(c,id){
    const years=L.sowYears(ctx,id)/(1+bedBonus(ctx,c.slot)/100);
    if(!(Number.isFinite(years)&&years>0))throw Error('Thời điểm gieo trồng không hợp lệ');
    return {item:id,sownAt:now,chinNam:now+years,arrayGrowth:true};
  }
  // The game already collected and renewed seat crops. Identify only those
  // renewals, never a newly hand-planted or immature bed. For private caves
  // the optional local switch supplies the harvest step on the same clock.
  if(!manual)for(const c of entries)if(c.active){
    const frame=frames.get(c.dp),ids=new Set(c.goals.map(x=>x.id));
    for(let i=0;i<c.beds.length;i++){
      let b=c.beds[i],renewed=frame?.now===now&&frame.ripe.has(b)&&b.sownAt===now&&b.chinNam>now;
      const id=b.item;
      if(!renewed&&b.chinNam<=now&&ctx.content.items.has(id)&&
         (c.dp.seatTier===undefined||(frame?.now===now&&frame.ripe.has(b)&&!canStore(c,id)))){
        // A full local store can overflow only into a linked store with room.
        const dest=peers(c).find(d=>canStore(d,id));
        if(!dest)continue;
        b=c.beds[i]=crop(c,id);add(dest,id,unit-1);
        c.harvest+=unit;renewed=true;
      }
      if(!renewed||!ids.size||r.nhanVat.lockedItems?.includes(id))continue;
      const home=peers(c).find(d=>canStore(d,id));
      if(!home)continue;
      if(ids.has(id)){add(home,id,1);c.beds[i]=null;c.changes++}
      else c.renewed.push(i);
    }
  }
  let plantedNow=0;
  function fill(group,targets,extra){
    if(!targets.length)return;
    const stock=new Map(targets.map(({id})=>[id,r.nhanVat.tuiDo[id]||0]));
    for(const c of group){
      for(const [id,n] of Object.entries(c.kho))if(stock.has(id))stock.set(id,stock.get(id)+n);
      for(const b of c.beds)if(b&&stock.has(b.item))stock.set(b.item,stock.get(b.item)+unit);
    }
    const gap=t=>t.count-stock.get(t.id);
    const available=group.filter(c=>c.active&&Number.isSafeInteger(c.limit)&&c.limit>0&&c.beds.length<=c.limit);
    function sow(t,surplus,allowRenewed=true){
      const id=t.id;if(r.nhanVat.lockedItems?.includes(id))return;
      // Fill vacant beds before replacing any successfully renewed surplus.
      // Prefer local seed, then use an authorized link. Never touch the pouch.
      const passes=allowRenewed?[false,true]:[false];
      for(const reassign of passes)for(const local of [true,false])for(const c of available){
        for(;;){
          if(!surplus&&gap(t)<=0)return;
          let i=c.beds.indexOf(null);
          if(i<0&&c.beds.length<c.limit)i=c.beds.length;
          if(i<0&&!reassign)break;
          if(i<0&&!c.renewed.length)break;
          const donor=local?c:peers(c).find(d=>d!==c&&d.kho[id]>0);
          if(!donor||!Number.isSafeInteger(donor.kho[id])||donor.kho[id]<1)break;
          if(i<0){
            i=c.renewed[0];
            const old=c.beds[i].item,dest=peers(c).find(d=>canStore(d,old));
            if(!dest)break;
            add(dest,old,1);c.renewed.shift();
          }
          add(donor,id,-1);
          c.beds[i]=crop(c,id);c.changes++;plantedNow++;
          stock.set(id,stock.get(id)+unit-(shared||donor===c?1:0));
        }
      }
    }
    for(const t of targets)if(gap(t)>0)sow(t,false);
    // A missing seed, lock or disconnected cave can leave a target short
    // indefinitely. The shared spare-bed switch still permits vacant beds
    // after every reachable shortage has had its turn. Keep local rules and
    // leave other renewed crops alone until all targets are covered.
    if(extra){
      const covered=targets.every(t=>gap(t)<=0);
      if(shared||covered)for(const t of targets)sow(t,true,covered);
    }
  }
  if(shared)fill(entries,entries[0].goals,shared.extraBeds===true);
  else for(const c of entries)if(c.active)fill([c],c.goals,true);
  // All checks and calculations complete before any physical store changes.
  for(const c of entries){
    if(c.spent)c.dp.kho=c.kho;
    if(c.changes||c.harvest)c.dp.linhDien=c.beds.filter(Boolean);
    if(c.harvest)L.noteEstateYield(c.dp,now,'herbs',c.harvest);
  }
  const harvested=entries.reduce((n,c)=>n+c.harvest,0);
  if(!manual&&(harvested||plantedNow)){
    const msg=[harvested?'đã thu '+harvested+' linh dược':'',plantedNow?'đã trồng '+plantedNow+' luống':''].filter(Boolean).join(', ');
    L.log(ctx,'Linh điền · '+msg+'.','system',undefined,{group:'nha',slot:entries.find(c=>c.active).slot});
  }
  return plantedNow;
}

function QiFieldPlan({run,dp,place}){
  const R=tt.React,h=R.createElement,L=tt.core.index;
  const [,refresh]=R.useReducer(i=>i+1,0),[error,fail]=R.useState(''),[note,write]=R.useState('');
  R.useEffect(()=>{write('')},[run.nam]);
  const ctx={...tt.game.env,run,content:tt.content},slot=run.viTri;
  const rows=qiAllCaves(ctx),local=rows.find(c=>c.slot===slot&&c.dp===dp);
  if(!local)return null;
  const shared=qiWhole(run),key=shared?qiWholeKey(run):place;
  const plan=shared||orders.get(place)||blankPlan(),fields=shared?rows:[local];
  const route=qiCaveGroup(ctx,slot),group=new Set(route.map(c=>c.slot));
  const view=shared?qiFieldView(run,fields):{...dp,tended:qiTends(run,local),donors:route.slice(1)};
  const current=rows.filter(c=>c.slot===slot).concat(rows.filter(c=>c.slot!==slot));
  const empty=c=>Math.max(0,L.fieldBeds(c.dp)-c.dp.linhDien.length);
  const free=fields.reduce((n,c)=>n+(qiTends(run,c)?empty(c):0),0);
  const beds=rows.reduce((n,c)=>n+L.fieldBeds(c.dp),0),busy=rows.reduce((n,c)=>n+c.dp.linhDien.length,0);
  function save(fn){
    try{fn();fail('');write('');refresh();return true}
    catch{fail('Không lưu được. Vẫn dùng thiết lập cũ.');return false}
  }
  const change=updates=>save(()=>editOrder(key,updates));
  function toggle(label,on,fn,cls){
    return h('label',{className:'qi-cave-check ui-toggle '+cls+(on?' bat':'')},
      h('input',{type:'checkbox',checked:!!on,onChange:e=>save(()=>fn(e.target.checked))}),
      h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
  }
  function plant(){
    let count=0,reason='';
    tt.game.actKinhMach(next=>{
      const r=next.run;
      if(!live||r.viTri!==slot||r.active?.waiting?.kind!=='linh_dien'||
         orderKey(r,slot,L.dongPhuTai(next,slot)||{})!==place||qiWhole(r)!==shared||
         (orders.get(key)||null)!==plan||r.ketThuc||next.readOnly)return reason='Linh điền đã thay đổi. Hãy mở lại.';
      count=qiBedOrders(next,null,slot);
    });
    if(reason||count)return write(reason||'Đã trồng '+count+(count===1?' luống.':' luống.'));
    const goals=plan.targets.filter(t=>L.canSow(tt.content.items.get(t.id)));
    const short=goals.filter(t=>qiStock(run,view,t.id).projected<t.count);
    if(shared&&!plan.extraBeds&&goals.length&&!short.length)return write('Linh dược đang trồng và số hiện có đã đủ mọi mức dự trữ.');
    const wanted=shared?(plan.extraBeds?goals:short):(short.length?short:goals);
    const stored=wanted.filter(t=>rows.some(c=>c.dp.kho[t.id]>0));
    const locked=t=>run.nhanVat.lockedItems?.includes(t.id);
    const inPouch=wanted.some(t=>!locked(t)&&run.nhanVat.tuiDo[t.id]>0);
    write(!goals.length?'Chưa đặt mức dự trữ cho loại linh dược trồng được nào.':
      stored.some(t=>!locked(t))?'Không thể đưa hạt giống chưa khóa đến luống trống. Hãy kiểm tra chế độ chăm sóc và Truyền tống trận.':
      stored.length?'Tất cả hạt giống trong kho cho các mục tiêu này đều đã khóa.':
      inPouch?'Hãy chuyển hạt giống từ túi đồ vào kho. Đồ trong túi được tính vào lượng dự trữ nhưng không thể trồng trực tiếp ở đây.':
      wanted===short?'Kho không có hạt giống của các loại linh dược còn thiếu.':'Kho không có hạt giống của các loại linh dược đã chọn.');
  }
  return h('div',{className:'qi-field-plan'},
    h('div',{className:'qi-cave-plan'},
      dp.seatTier===undefined&&toggle('Tự chăm sóc linh điền này',qiTends(run,local),personal=>editOrder(place,{personal}),'qi-personal'),
      toggle('Dùng chung kế hoạch cho mọi động phủ',!!shared,v=>qiFieldSwitch(run,current,v),'qi-unified'),
      h('details',{className:'qi-cave-sites'},h('summary',null,rows.length+(rows.length===1?' động phủ':' động phủ')+' · '+busy+'/'+beds+' luống đã trồng'),
        current.map(c=>h('div',{key:c.slot},
          h('b',null,c.name+(c.slot===slot?' · Tại đây':'')),
          h('span',null,c.dp.linhDien.length+'/'+L.fieldBeds(c.dp)+' luống · '+(qiTends(run,c)?'Tự chăm sóc':'Thủ công') +(!c.dp.truyenTong?.pham?' · Chưa đặt trận':c.slot===slot?' · Đã đặt trận':group.has(c.slot)?' · Đã liên kết':' · Kho riêng')))),
        h('small',null,'Bật chăm sóc ở từng linh điền. Linh điền riêng sẽ tự thu hoạch và trồng lại khi bật. Muốn dùng chung kho, cả hai động phủ phải đặt Truyền tống trận trong Trận nhãn. Chỉ có cổng tông môn thì chưa đủ.')),
      shared?h('small',null,'Chỉ linh điền bật chăm sóc mới tự trồng bằng hạt giống trong kho. Muốn dùng chung kho, cả hai nơi phải có Truyền tống trận.'):
        orders.get(qiWholeKey(run))?.started?h('small',null,'Đang dùng mục tiêu riêng. Bật lại để khôi phục kế hoạch chung.'):
        h('small',null,'Kế hoạch riêng vẫn được lưu. Lần đầu dùng chung, mỗi loại linh dược sẽ lấy mục tiêu cao nhất trong các kế hoạch.'),
      shared&&toggle('Trồng cả luống dư khi có mục tiêu chưa thể đạt',!!plan.extraBeds,extraBeds=>editOrder(key,{extraBeds}),'qi-spare'),
      !!(plan.targets.length&&plan.cropMode==='stock'&&tt.game.actKinhMach)&&h('div',{className:'qi-cave-fill'},
        h('button',{type:'button',disabled:!free,onClick:plant},'Trồng vào luống trống'),h('small',null,free+' luống trống')),
      note&&h('small',{role:'status'},note),error&&h('small',{role:'alert',className:'chu-do'},error)),
    h(QiStockTable,{key,zone:'field',place:key,run,dp:view,plan,change}));
}

// Use the same cave, upkeep and meditation preview as the game. A fully
// depleted fund disables the disks, so ask what they would do on a copy.
function qiFundView(ctx,L,dp,balance){
  const r=ctx.run,slot=r.viTri;
  let view=ctx;
  if(balance!==dp.formationFund){
    const funded={...dp,formationFund:balance},copy={...r},home=r.noiChon[slot];
    if(home?.dongPhu===dp){
      copy.noiChon={...r.noiChon,[slot]:{...home,dongPhu:funded}};
    }else{
      const pair=Object.entries(r.admin||{}).find(([,st])=>st.seatCave===dp);
      if(!pair)return;
      const [id,st]=pair;
      copy.admin={...r.admin,[id]:{...st,seatCave:funded}};
    }
    view={...ctx,run:copy};
    if(L.dongPhuTai(view,slot)!==funded)return;
  }
  return view;
}
function qiFundPreview(ctx,L,dp){
  const wait=ctx.run.active?.waiting,view=qiFundView(ctx,L,dp,dp.formationFund||1);
  if(!view)return;
  return L.chuanBiBeQuan(view,wait?.kind==='be_quan'?wait.data??{}:{});
}
function qiFundInfo(ctx,L,surface){
  const r=ctx.run,slot=r.viTri,enc=r.active,wait=enc?.waiting;
  if(!live||!slot||r.ketThuc||r.tran||!enc||enc.done)return;
  if(surface==='vein'?(enc.id!=='ev.linh_mach_tong_mon'||wait||enc.slot!==slot):
     wait?.kind!==(surface==='sit'?'be_quan':'tran_nhan'))return;
  const dp=L.dongPhuTai(ctx,slot);
  if(!dp?.formations?.some(id=>ctx.content.items.get(id)?.tran_phap?.kieu==='tu_linh'))return;
  const preview=qiFundPreview(ctx,L,dp);
  if(!preview)return;
  const gathering=preview.tuLinh;
  if(gathering&&gathering.source!=='fund')return;
  const fund=dp.formationFund??0,keep=L.caveUpkeep(ctx,dp),extra=gathering?.perYear??0,rate=keep+extra;
  if(![fund,keep,extra,rate].every(n=>Number.isFinite(n)&&n>=0))return;
  const admin=tt.core['admin/seat_cave'],pay=(L.cavePayView||admin.cavePayView)(r);
  const source=pay?.source||'pocket',pocket=Math.floor(r.nhanVat.linhThach||0);
  const funds={pocket},names={pocket:'Túi'};
  if(pay){
    funds.treasury=Math.floor(pay.treasury);
    names.treasury=pay.clan?'Kho nhà':'Kho tông';
  }
  if(!Number.isFinite(funds[source]))return;
  const site=qiReserveKey(r,dp,slot);
  const key=JSON.stringify([site,slot,enc.id,surface,r.nam,r.nhanVat.canhGioi,dp.formations,
    fund,keep,extra,source,pay?.clan,funds.pocket,funds.treasury]);
  return {site,key,slot,keep,extra,rate,fund,funds,names,source,max:preview.namToiDa,
    choose:!!pay&&surface==='sit'&&typeof (L.setCavePaySource||admin?.setCavePaySource)==='function'};
}
function qiFundNeed(q,span){
  const amount=Math.max(0,Math.ceil(q.keep*span.total+q.extra*span.sitting-q.fund));
  return Number.isSafeInteger(amount)?amount:null;
}
// Recheck the site and the selected payer on the live transaction. Use the
// native treasury ledger. A one-off payer choice leaves the cave default alone.
function qiFundSpend(surface,quote,span,source,amount){
  const L=tt.core.index,stale='Thông tin trận đã thay đổi. Xem lại số linh thạch cần nạp.';
  let done=false;
  tt.game.actKinhMach(ctx=>{
    const q=qiFundInfo(ctx,L,surface);
    if(ctx.readOnly||!q||q.key!==quote.key||!(q.extra>0)||!Number.isSafeInteger(amount)||
       amount<=0||amount!==qiFundNeed(q,span)||!(q.funds[source]>=amount))return stale;
    const err=qiFundDeposit(ctx,L,q,source,amount);
    done=!err;
    return err||undefined;
  });
  return done;
}
function qiFundDeposit(ctx,L,q,source,amount){
    const stale='Nguồn trả đã thay đổi. Kiểm tra lại quỹ trận nhãn.';
    const swap=source!==q.source,set=L.setCavePaySource||tt.core['admin/seat_cave']?.setCavePaySource;
    if(swap&&(!q.choose||set(ctx,source)))return stale;
    try{
      const treasury=(L.seatPayTreasury||tt.core['progress/seat_cave'].seatPayTreasury)(ctx,q.slot);
      if(!!treasury!==(source==='treasury')||(treasury&&!(treasury.balance>=amount)))return stale;
      const err=(L.fundFormations||tt.core['progress/formation'].fundFormations)(ctx,amount);
      if(err)return err;
      return null;
    }finally{
      if(swap)set(ctx,q.source);
    }
}
function QiFundCard({surface}){
  const R=tt.React,h=R.createElement;
  const [review,setReview]=R.useState(null),[message,setMessage]=R.useState(null);
  const pending=R.useRef(null);
  const q=safe('array rates',()=>read((ctx,L)=>qiFundInfo(ctx,L,surface)));
  const key=q?.key;
  // Changing a payer or balance voids the review even if the
  // original value is subsequently selected again.
  R.useEffect(()=>{
    if(pending.current&&pending.current.key!==key){
      pending.current=null;
      setReview(null);
    }
  },[key]);
  if(!q)return null;
  return safe('array coverage',()=>{
    const num=n=>n.toLocaleString('vi-VN',{maximumFractionDigits:4});
    const wrap=(...rows)=>h('section',{className:'qi-fund','data-surface':surface,'aria-label':'Quỹ trận nhãn'},...rows);
    if(!q.extra)return wrap(h('strong',null,'Tụ linh'),h('div',null,'Không tăng linh khí tại đây. Chỉ tính phí nuôi trận thông thường.'));
    const plans=[100,200].map(y=>({id:String(y),label:y+' năm',total:y,sitting:y}));
    const active=review?.key===key?review:null;
    const span=active&&plans.find(x=>x.id===active.id);
    const cover=Math.floor(q.fund/q.rate*10+1e-9)/10;
    const title=h('div',{className:'qi-fund-title'},h('strong',null,surface==='eye'?'Tụ linh':'Quỹ trận nhãn'),
      h('b',null,cover===0&&q.fund>0?'<0,1 năm ngồi tu':num(cover)+' năm ngồi tu'));
    if(surface==='vein')return wrap(title,h('div',{className:'qi-fund-rates'},'Chọn thời gian trong Bế quan. Quỹ sẽ tự nạp khi bắt đầu.'));
    const rates=h('div',{className:'qi-fund-rates'},num(q.fund)+' trong quỹ · ',h('span',null,num(q.keep)+' nuôi trận + '),h('span',null,num(q.extra)+' ngồi tu mỗi năm'));
    const button=(props,...kids)=>h('button',{type:'button',...props},...kids);
    const clear=()=>{pending.current=null;setReview(null);setMessage(null)};
    const pick=(id,source)=>{const next={key,id,source};pending.current=next;setReview(next);setMessage(null)};
    if(!span){
      const choices=plans.map(plan=>{
        const amount=qiFundNeed(q,plan);
        return button({key:plan.id,'data-qi-years':plan.id,disabled:!amount,
          onClick:()=>pick(plan.id,q.source)},h('strong',null,plan.label),
          h('span',null,amount===null?'Không khả dụng':amount?'+'+num(amount):'Đã đủ'));
      });
      return wrap(title,rates,h('div',{className:'qi-fund-row'},...choices),
        message?.site===q.site&&message.fund===q.fund&&h('div',{role:'status',className:'qi-fund-status'},message.text));
    }
    const amount=qiFundNeed(q,span),source=active.source,available=q.funds[source];
    const confirm=()=>{
      if(pending.current!==active||!amount||!(available>=amount))return;
      clear();
      const ok=safe('array deposit',()=>qiFundSpend(surface,q,span,source,amount),false);
      setMessage({site:q.site,fund:q.fund+(ok?amount:0),text:ok?'Đã nạp '+num(amount)+' từ '+q.names[source]+'.':'Quỹ đã thay đổi. Kiểm tra lại số lượng.'});
    };
    const label=span.label+' ngồi tu';
    return wrap(title,
      h('div',{className:'qi-fund-cost'},'Nạp ',h('strong',null,num(amount)),' linh thạch cho '+label+'?'),
      h('div',{className:'qi-fund-balance'},q.names[source]+' · '+num(available)+' hiện có',
        available<amount&&h('strong',null,' · '+num(amount-available)+' còn thiếu')),
      h('div',{className:'qi-fund-row'},
        button({className:'qi-fund-confirm',disabled:!amount||!(available>=amount),onClick:confirm},'Xác nhận'),
        button({className:'qi-fund-cancel',onClick:clear},'Hủy')));
  },null);
}
function qiSetupFund(handle){
  const path='hud/screens/ManDongPhu',R=tt.React;
  if(!handle.patchable(path).some(p=>p.path===path&&p.names?.includes('TranNhan')))return;
  handle.patch(path,'TranNhan',base=>function(){
    const panel=base.apply(this,arguments);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    if(!ready||!panel)return panel;
    return safe('array eye',()=>{
      const rows=panel.props.children;
      if(!Array.isArray(rows))return panel;
      const i=rows.findIndex(c=>c?.type==='fieldset');
      if(i<0)return panel;
      const next=rows.slice();
      const field=rows[i];
      next[i]=R.cloneElement(field,{className:(field.props.className||'')+' qi-eye-native'});
      next.splice(i+1,0,R.createElement(QiFundCard,{key:'qi-fund',surface:'eye'}));
      return R.cloneElement(panel,{children:next});
    },panel);
  });
}

// Preview an active array on a copy. Use the game's full form calculation,
// including pill counts, item packing, dynamic end conditions and warnings.
// No game state is changed by rendering, editing, or dismissing this form.
function qiSittingPlan(ctx,L,game,q,choice,source){
  if(!q?.extra||!choice||!Array.isArray(choice.dan)||!(q.max>0))return;
  if(source!=='off'&&!Number.isFinite(q.funds[source]))return;
  const cave=L.dongPhuTai(ctx,q.slot);
  const view=qiFundView(ctx,L,cave,Math.max(q.fund,Math.ceil(q.max*q.rate)));
  if(!view)return;
  const result=(game.prepareSeclusion||game.chuanBiBeQuan).call({read:fn=>fn({...view,readOnly:true,readCache:new Map()})},choice);
  const cb=result?.cb,total=result?.years,refine=result?.sitItems?.years??0;
  if(cb?.tuLinh?.source!=='fund'||cb.tuLinh.perYear!==q.extra||
     !Number.isFinite(total)||total<0||!Number.isFinite(refine)||refine<0||refine>total+1e-9)return;
  const sitting=Math.max(0,total-refine),amount=qiFundNeed(q,{total,sitting});
  if(amount===null)return;
  const B=tt.core['progress/be_quan'],rent=B.retreatRent(cb,total),merit=B.retreatMerit(cb,total);
  const short=source==='off'?0:Math.max(0,amount+(source==='pocket'?rent:0)-q.funds[source]);
  const blocked=!!cb.chan||total<=0||rent>q.funds.pocket||merit>(ctx.run.nhanVat.congHien??0);
  // Only the meditation portion is left when the game finishes refining.
  const years=Math.max(0,(q.fund+amount-q.keep*refine)/q.rate);
  const preview={...result,cb:{...cb,tuLinh:{...cb.tuLinh,years}}};
  return {q,source,amount,total,refine,sitting,short,blocked,preview};
}
function QiSittingCost({plan,choose}){
  const h=tt.React.createElement,{q,source,sitting,refine,amount,short}=plan;
  const num=n=>n.toLocaleString('vi-VN',{maximumFractionDigits:3});
  const off=source==='off',sources=q.choose?['pocket','treasury']:['pocket'];
  const label=off?'Tắt':!amount?'Đã đủ':num(amount)+' linh thạch';
  const summary=off?'Chỉ dùng số tiền có sẵn trong quỹ trận nhãn.':!amount?'Quỹ trận nhãn đã đủ cho đợt này.':
    short?q.names[source]+' còn thiếu '+num(short)+' linh thạch. Hãy rút ngắn thời gian hoặc đổi nguồn trả.':
    'Trích từ '+q.names[source]+' khi bắt đầu · '+num(q.fund)+' trong quỹ trận nhãn';
  return h('section',{className:'qi-fund','data-surface':'sit','aria-label':'Quỹ trận nhãn'},
    h('div',{className:'qi-fund-title'},h('strong',null,'Tự nạp thêm'),
      h('b',{'aria-live':'polite','data-qi-debit':off?0:amount},label)),
    h('div',{className:short?'chu-do':'qi-fund-rates'},summary),
    !off&&refine>0&&h('div',null,num(refine)+' năm luyện hóa · '+num(sitting)+' năm ngồi tu'),
    (off||amount>0)&&h('div',{className:'qi-fund-row','aria-label':'Nguồn trả cho đợt này'},
      ...[...sources,'off'].map(s=>h('button',{type:'button',key:s,'data-qi-pay':s,
        'aria-pressed':s===source,onClick:()=>choose({site:q.site,source:s})},q.names[s]||'Tắt'))));
}
// Only issue a quote for the native Seclusion screen. The original game
// instance continues to handle all real actions, including the lifespan prompt.
function qiSetupAutoFund(handle){
  const has=(path,name)=>handle.patchable(path).some(x=>x.path===path&&x.names?.includes(name));
  const api='hud/context',encounter='core/encounter/encounter';
  if(!has(api,'useGameInstance')||!has(encounter,'resumeEncounterSteps'))return;
  const tickets=new WeakMap(),bridge={current:null};
  handle.patch(api,'useGameInstance',base=>function(){
    const game=base.apply(this,arguments),frame=bridge.current;
    if(!frame)return game;
    if(frame.facade)return frame.facade;
    const quote=choice=>{
      const plan=safe('session quote',()=>read((ctx,L)=>qiSittingPlan(ctx,L,game,frame.q,choice,frame.source)));
      frame.choice=choice;
      frame.plan=plan;
      return plan&&plan.source!=='off'?plan.preview:(game.prepareSeclusion||game.chuanBiBeQuan).call(game,choice);
    };
    // Bind the price to the submitted choice only, never to a tentative
    // render. An abandoned render cannot change who pays on the open form.
    const start=(choice,...args)=>{
      const plan=frame.shown;
      if(plan&&choice===frame.choice&&plan.source!=='off'){
        tickets.set(choice,{key:plan.q.key,amount:plan.amount,source:plan.source,game});
      }
      return (game.enterSeclusionAsync||game.nhapDinhAsync).call(game,choice,...args);
    };
    frame.facade=new Proxy(game,{get(target,key){
      if(key==='prepareSeclusion'||key==='chuanBiBeQuan')return quote;
      if(key==='enterSeclusionAsync'||key==='nhapDinhAsync')return start;
      const value=target[key];
      return typeof value==='function'?value.bind(target):value;
    }});
    return frame.facade;
  });
  // The final choice object is forwarded unchanged by nhapDinhAsync.
  // A null choice is cancellation. No other encounter or resumed session
  // carries a ticket. Spending and entering use one native transaction.
  handle.patch(encounter,'resumeEncounterSteps',base=>function*(ctx,choice,...rest){
    const ticket=choice&&tickets.get(choice);
    if(ticket&&live&&ctx.run.active?.waiting?.kind==='be_quan'){
      tickets.delete(choice);
      const {key,amount,source,game}=ticket,L=tt.core.index;
      const plan=safe('session check',()=>{
        const q=qiFundInfo(ctx,L,'sit');
        if(ctx.readOnly||!q||q.key!==key)return;
        return qiSittingPlan(ctx,L,game,q,choice,source);
      });
      if(!plan||plan.amount!==amount||plan.blocked||plan.short||
         (amount>0&&qiFundDeposit(ctx,L,plan.q,source,amount))){
        ctx.run.thongBao='Quỹ trận nhãn đã thay đổi. Xem lại trước khi bế quan.';
        return;
      }
    }
    return yield*base.call(this,ctx,choice,...rest);
  });
  return bridge;
}

// Sect Spirit Vein is an encounter. Its private peak choice also opens
// Seclusion for a sect head. Keep the native list and choice numbers intact.
function qiSetupVein(handle){
  const path='hud/RunPanels',R=tt.React;
  if(!handle.patchable(path).some(p=>p.path===path&&p.names?.includes('EncounterPanel')))return;
  handle.patch(path,'EncounterPanel',original=>function(){
    const panel=original.apply(this,arguments);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    if(!ready||!panel)return panel;
    return safe('sect spirit vein',()=>{
      const run=tt.state().run,enc=run?.active;
      if(enc?.id!=='ev.linh_mach_tong_mon'||enc.waiting||enc.done||enc.slot!==run.viTri||
         run.ketThuc||run.tran||!tt.core.index.dongPhuTai({run,content:tt.content},run.viTri))return panel;
      const rows=panel.props.children;
      if(!Array.isArray(rows))return panel;
      const at=rows.findIndex(row=>row?.type===R.Fragment&&Array.isArray(row.props.children)&&
        row.props.children.some(child=>child?.type==='p'));
      if(at<0)return panel;
      const body=rows[at],parts=body.props.children.slice(),next=rows.slice();
      const card=R.createElement('div',{key:'qi-vein-'+enc.slot,className:'qi-vein-slot',
        style:{minWidth:0,maxHeight:'36dvh',overflowY:'auto',flex:'0 1 auto'}},
        R.createElement(QiFundCard,{run,surface:'vein'}));
      parts.splice(parts.findIndex(el=>el?.type==='p')+1,0,card);
      next[at]=R.cloneElement(body,{children:parts});
      return R.cloneElement(panel,{children:next});
    },panel);
  });
}

// Promotion and titles occupy the same part of the Affairs screen, but use
// different clocks. Read the active faction's own rule, never its seat rank.
function qiRankName(s){return String(s||'').replace(/(^|\s)\S/g,c=>c.toUpperCase())}
function qiRankNumber(n){return Math.floor(n).toLocaleString('vi-VN')}
function qiRankScore(n,need){
  // A rounded 69.999 must never look like a passing 70.
  return n<need && Number(n.toFixed(2))>=need?'dưới '+need:rounded(n,2);
}
function qiRankData(v){
  return read((ctx,L)=>{
    const k=v.key,st=ctx.run.admin?.[k],clan=v.kind==='clan';
    if(!st||st.kind!==v.kind||st.role!==v.role)return;
    const A=tt.core['balance/admin'],up=tt.core['admin/ascend'],info=L.infoOf(ctx,k);
    if(!info||!A?.ASCEND_RULES||!up?.ascendRule||!L.tierLadder||!L.TIER_HEAD_FLOOR)return;
    const ladder=L.tierLadder(info),pos=ladder.indexOf(info.tier);
    if(pos<0||ladder.length<2||!Array.isArray(v.stats))return;
    const label=stat=>v.stats.find(s=>s.stat===stat)?.label||stat;
    const name=id=>qiRankName(L.tierName(id));
    const levels=ladder.map((id,i)=>{
      const rule=i?qiSpringRule(ctx,k,A.ASCEND_RULES[ladder[i-1]]):null;
      if(i&&rule?.to!==id)throw Error('Không nhận ra lộ trình nâng bậc');
      const floor=L.TIER_HEAD_FLOOR[id];
      // The first two clan tiers share an estate upgrade table.
      const seatTier=({hao_toc:0,tieu_gia_toc:0,gia_toc:1,the_gia:2,mon_phai:0,tong_mon:1,dai_tong_mon:2})[id];
      const beds=seatTier==null?null:L.fieldBeds?.({seatTier,fieldLevel:999});
      return {id,name:name(id),rule,realm:rule?L.canhGioi(floor).ten:'',floor,
        cost:rule?up.ascendCost(ctx,k,rule):0,
        limits:[(clan?A.BRANCH_CAP:tt.core['balance/trade']?.SECT_BRANCH_CAP)?.[id],
          A.HOLDING_CAP?.[id],A.HOLDING_TIER_MULT?.[id],A.GOODS_CAP?.[id],
          beds,clan?A.CLAN_GOODS_PHAM?.[id]:tt.core['balance/sect']?.PHAM_TANG?.[id],
          clan?null:A.ERRAND_MAX?.[id],clan?null:A.BASE_INCOME?.[i],clan?null:A.UPKEEP?.[i]]};
    });
    const now=levels[pos],next=levels[pos+1],rule=up.ascendRule(ctx,k);
    if(rule?.to!==next?.id)return;
    const stats=Object.entries(rule?.min||{}).map(([id,need])=>{
      const value=st[id],goal=v.stats.find(s=>s.stat===id)?.goal;
      return {id,need,value,goal,label:label(id),pass:value>=need};
    });
    const head=st.role==='head',player=ctx.run.nhanVat.canhGioi;
    const realmOK=!rule||player>=next.floor||(next.id==='dai_tong_mon'&&
      (up.realmOk?.(ctx,k,next.id)??up.ascendLines(ctx,k,{...st,role:'head'}).at(-2)?.ok));
    const where=L.placeBlock(ctx,k,st),block=rule?up.ascendTierBlock(ctx,k,st):null;
    const ready=!!(v.tierUp&&!v.lock&&!block&&rule&&head),hold=rule?.hold||0;
    const passed=Math.min(hold,st.ascendStreak||0),term=L.termYears(ctx);
    const data={clan,head,now,next,levels,pos,stats,passed,hold,term,ready,realmOK,where,block,
      spring:qiRankSpring(ctx,k),
      balance:st.treasury,location:clan?'phủ đệ':'trụ sở tông môn',lock:v.lock,
      here:!where,player:L.canhGioi(player).ten,stat:label('prestige'),label,
      timing:v.council?.next,bonus:A.ASCEND_PRESTIGE,year:v.year,
      done:v.titles?.done||[],steps:v.titles?.steps||[],v};
    // Retain native earned-title lore, award year and reward in the guide.
    data.titleInfo=row=>qiRankTitle(row,data,ctx,L,st);
    data.tips=id=>qiRankTips(data,st,id);
    return data;
  });
}
function qiRankTips(d,st,id){
  const tips=[],works=d.v.works||[],F=tt.core['admin/focus'];
  const sign=n=>n>0?'+'+n:String(n);
  for(const w of works){
    const bonus=w.stats?.find(s=>s.stat===id)?.amount||0;
    const f=w.focus?.current,choices=F?.focusTable?.(st,w.id)||{};
    const current=choices[f]?.stat?.[id]||0;
    const pick=w.focus?.options?.find(o=>choices[o.id]?.stat?.[id]>current&&!o.block);
    const gain=pick?(choices[pick.id].stat[id]-current)*(w.level-1):0;
    const canGrow=w.level<w.max&&!st.works?.[w.id]?.building;
    const extra=canGrow?bonus+(pick?choices[pick.id].stat[id]:current):0;
    if(!gain&&extra<=0)continue;
    let instruction='Kho đồ → '+w.name;
    if(gain)instruction+=' → '+pick.name;
    if(extra)instruction+=(gain?', rồi nâng lên':' →')+' cấp '+(w.level+1);
    tips.push(instruction+' ('+sign(gain+extra)+' '+d.label(id)+(f&&pick?', thay cho '+Lname(w,f):'')+').');
  }
  function Lname(w,f){return w.focus.options.find(o=>o.id===f)?.name||f}
  // Compare policy chips with the current choice. Include real trade-offs.
  const options=[];
  for(const p of d.v.policies||[]){
    const value=(o,s)=>o?.chips?.find(c=>c.kind==='stat'&&c.stat===s)?.value||0;
    const base=p.levels[p.level];
    for(const o of p.levels){
      const diff=s=>value(o,s)-value(base,s),gain=diff(id);
      if(gain<=0)continue;
      const effect=[id,...['power','defense','prestige'].filter(s=>id!==s&&diff(s))].map(s=>sign(diff(s))+' '+d.label(s));
      const rate=o.chips.find(c=>c.kind==='upkeep')?.value??1,old=base.chips.find(c=>c.kind==='upkeep')?.value??1;
      if(rate!==old)effect.push('phí duy trì ×'+rounded(rate));
      options.push({gain,loss:effect.length,line:'Chính sách → '+p.name+' → '+o.name+' ('+effect.join(', ')+').'});
    }
  }
  options.sort((a,b)=>a.loss-b.loss||b.gain-a.gain);
  if(options.length)tips.splice(1,0,options[0].line);
  if(!tips.length||id==='prestige')tips.push(id==='prestige'?'Nhận thêm danh hiệu để nâng mục tiêu '+d.stat+'.':
    d.clan&&id==='power'?'Rèn luyện tộc nhân và giúp họ đạt Kết Đan.':'Mở '+d.label(id)+' trong màn Sự vụ để xem các nguồn cộng và trừ điểm.');
  return tips.slice(0,3);
}
function qiRankTitle(row,d,ctx,L,st){
  const def=ctx.content.factionTitles.get(row.id),[feat,w,focus]=(def?.moc?.dem||'').split(':');
  const n=def?.moc?.n??row.n,bonus=def?.uy_danh??row.uyDanh;
  let task,unit='',hint='';
  if(feat==='nam_huong'){
    const b=w==='shop'?'Tiệm':L.workName(ctx,d.v.key,w);
    const pick=L.focusName(w,focus),state=st.works?.[w],current=state?.focus;
    task='Giữ '+b+' → '+pick+' trong '+n+' năm liên tiếp.';
    unit=' năm';
    if(focus==='auction_house'&&d.now.id!=='the_gia')hint='Mở khi đạt bậc Thế gia.';
    else if(!(state?.level>=2))hint='Nâng '+b+' lên cấp 2 để chọn hướng.';
    else if(state.refocus)hint='Đang đổi hướng.';
    else if(current===focus)hint='Đang áp dụng · Còn '+Math.max(0,n-row.value)+' năm theo hướng này.';
    else hint=current?'Hướng hiện tại · '+L.focusName(w,current):'Chọn hướng này trong Kho đồ.';
  }else if(feat==='len_canh'){
    const realm={ket_dan:3,nguyen_anh:4,hoa_than:5}[w];
    if(realm)task='Có '+n+' '+(d.clan?(n===1?'tộc nhân':'tộc nhân'):(n===1?'môn nhân':'môn nhân'))+' đột phá lên '+L.canhGioi(realm).ten+'.';
    hint='Không tính lần đột phá của ngươi và những người vốn đã đạt cảnh giới này.';
  }else if(feat==='san_pham'){
    task=w==='field'?'Sản xuất '+n+' viên đan với Linh điền cấp 2 trở lên → '+L.focusName('field','herb')+'.':
      w==='alchemy'?'Cử người đến Đan đường và sản xuất '+n+' viên đan.':'Cử người đến Khí đường và sản xuất '+n+' pháp khí.';
    hint='Tính sản phẩm của thế lực, kể cả đã bán. Không tính đồ ngươi tự luyện chế.';
  }else{
    task={
      dai_hoi_nhat:'Giúp tông môn giành ngôi đầu Vạn Tông Đại Hội trong '+n+' năm khác nhau.',
      giu_nui:'Giữ vững sơn môn qua '+n+' lần bị vây núi.',
      thang_chien:'Thắng '+n+' cuộc chiến, dù là bên công hay bên thủ.',
      chu_hau:'Có cùng lúc '+n+' chư hầu còn tồn tại.',
      doi:'Có cùng lúc '+n+' thế hệ tộc nhân còn sống. Không tính ngươi.',
      nam_tai_vi:'Đứng đầu tổng cộng '+n+' năm.',
      tham_hiem_tang:'Vượt tổng cộng '+n+' tầng trong các chuyến thám hiểm tông môn đã hoàn thành.'
    }[feat];
    if(feat==='nam_tai_vi')unit=' năm';
    if(feat==='chu_hau'||feat==='doi')hint='Chỉ ghi nhận mức cao nhất từng đạt.';
    if(feat==='dai_hoi_nhat')hint='Lấy năm dự đại hội đầu tiên được ghi nhận làm mốc. Các lần thắng sau không cần liên tiếp.';
  }
  return {task:task||def?.mo_ta||row.desc,bonus,hint,unit};
}
function qiRankStatus(d){
  if(!d.next)return 'Đã đạt bậc cao nhất';
  if(!d.head)return 'Chỉ người đứng đầu mới có thể nâng bậc';
  if(d.ready)return 'Đã đủ điều kiện · Chọn Nâng bậc';
  const s=d.stats.find(s=>!s.pass);
  if(s)return s.label+' '+qiRankScore(s.value,s.need)+' / '+s.need+' · '+d.passed+'/'+d.hold+' kỳ';
  if(d.passed<d.hold)return 'Đã đủ điểm · '+d.passed+'/'+d.hold+' kỳ'+(d.timing?' · Kiểm tra tiếp vào năm '+d.timing:'');
  if(!d.realmOK)return 'Cần đạt '+d.next.realm+(d.next.id==='dai_tong_mon'?' (người đứng đầu hoặc lão tổ)':'');
  if(d.balance<d.next.cost)return 'Kho còn thiếu '+qiRankNumber(Math.ceil(d.next.cost-d.balance))+' linh thạch';
  return d.lock?.text||d.block||'Kiểm tra điều kiện mở đại điển';
}
function qiRankPath(d){
  return d.now.name+(d.next?' → '+d.next.name:'');
}
function qiRankOpen(d,first){
  qiModal(d.v.name,(host,dialog)=>{
    dialog.classList.add('qi-ranks');
    const node=qiNode,btn=qiButton,fmt=qiRankNumber;
    const nav=node(host,'div','qi-r-tabs'),body=node(host,'div','qi-r-body');
    const buttons=[],items=d.done.length+d.steps.length;
    let earned=!d.steps.length;
    function title(t){node(body,'div','qi-r-heading',t)}
    function note(t){node(body,'div','qi-r-note',t)}
    function pair(box,label,value,cls=''){
      const row=node(box,'div','qi-r-pair '+cls);
      node(row,'span','',label);node(row,'b','',value);return row;
    }
    function check(label,ok,value){
      pair(body,(ok?'✓ ':'○ ')+label,value,ok?'met':'missing');
    }
    function benefitLine(i,changes){
      const l=d.levels[i],prev=d.levels[i-1],rows=[];
      const labels=['Số chi nhánh tối đa','Số sản nghiệp cơ bản','Thu nhập từ sản nghiệp','Sức chứa hàng hóa','Số luống tối đa','Phẩm đan tối đa','Việc tìm vật','Thu nhập cơ bản mỗi năm','Bổng lộc cơ bản mỗi năm'];
      l.limits.forEach((n,j)=>{
        if(!Number.isFinite(n))return;
        const before=prev?.limits[j],show=v=>j===2?'×'+v:v;
        if(changes&&n===before)return;
        rows.push([labels[j],changes&&Number.isFinite(before)?show(before)+' → '+show(n):show(n)]);
      });
      const panel=node(body,'div','qi-r-benefits');
      for(const [a,b] of rows)pair(panel,a,b);
      if(['gia_toc','tong_mon'].includes(l.id))note('Mở lễ hội khi có '+(d.clan?'Tổ miếu':'Chính điện')+' từ cấp 1 trở lên.');
      if((changes||!d.next&&i===d.pos)&&l.limits[4]>prev?.limits[4])note('Muốn thêm luống, cần mua tại '+(d.clan?'phủ đệ.':'động phủ tông môn.'));
      if(l.id==='the_gia')note('Tiệm cấp 2 có thể chọn hướng Đấu giá hành.');
      if(l.id==='dai_tong_mon'||l.id==='the_gia')note('Lễ hội đấu giá nay mở phiên đại đấu giá.');
    }
    function overview(){
      const head=node(body,'div','qi-r-lead');
      node(head,'div','qi-r-count','Bậc '+(d.pos+1)+'/'+d.levels.length);
      node(head,'b','',qiRankPath(d));
      if(d.spring){
        note(qiRankSiteText(d.spring));
        if(d.spring.fixed)note(qiRankAdvice(d.spring));
      }
      if(!d.next){
        note('Đã đạt bậc cao nhất. Các danh hiệu còn lại vẫn có thể nâng mục tiêu '+d.stat+'.');
        title('Lợi ích hiện tại');benefitLine(d.pos,false);
        note('Mỗi chi nhánh đang hoạt động thêm một ô sản nghiệp.'+(d.clan?'':' Thu nhập và bổng lộc tính bằng linh thạch, chưa cộng trừ các hiệu ứng.'));return;
      }
      if(!d.head)note('Ngươi là lão tổ. Chỉ người đứng đầu mới có thể tích lũy các kỳ đạt chuẩn liên tiếp và mở đại điển.');
      if(d.ready)note('Đã đủ điều kiện. Đóng hướng dẫn, chọn Nâng bậc rồi chọn Mở đại điển.');
      else if(d.head&&d.lock?.text)note(d.lock.text);
      title('Điều kiện khi kết thúc mỗi kỳ nghị sự');
      for(const s of d.stats){
        const box=node(body,'div','qi-r-stat '+(s.pass?'met':'missing'));
        pair(box,(s.pass?'✓ ':'○ ')+s.label,qiRankScore(s.value,s.need)+' / '+s.need);
        const track=node(box,'div','qi-r-track');
        node(track,'i').style.width=Math.max(0,Math.min(100,100*s.value/s.need))+'%';
        if(Number.isFinite(s.goal)){
          const msg=s.goal<=s.need&&!s.pass?' · Nên đặt trên '+s.need:s.goal<s.need?' · Có nguy cơ không đạt':'';
          node(box,'small','','Mục tiêu '+rounded(s.goal)+msg);
        }
      }
      if(d.clan)note('Nhân đinh đo sức mạnh gia tộc trên thang 100 điểm, có tính cả tộc nhân đã được rèn luyện.');
      else note(d.label('power')+' phản ánh sức mạnh tông môn và chịu ảnh hưởng của công trình, chính sách cùng những người giữ chức.');
      check('Số kỳ liên tiếp',d.passed>=d.hold,d.passed+' / '+d.hold);
      if(d.timing&&d.head&&d.passed<d.hold){
        const dates=Array.from({length:d.hold-d.passed},(_,i)=>d.timing+i*d.term);
        note('Kiểm tra tiếp vào năm '+d.timing+'. '+(dates.length>1?'Có thể đủ điều kiện vào năm '+dates.at(-1)+' nếu mọi lần kiểm tra đều đạt và mỗi kỳ vẫn kéo dài '+d.term+' năm.':'Chỉ cần đạt thêm một kỳ.'));
      }
      note('Nếu bất kỳ chỉ số nào không đạt khi kiểm tra, chuỗi sẽ tính lại từ đầu. Các chỉ số này cũng phải đạt khi mở đại điển.');
      const weak=d.stats.filter(s=>!s.pass||s.goal<s.need);
      if(weak.length){
        title('Cách tăng điểm');
        note('Mỗi năm, các chỉ số dần tiến về mục tiêu. Khi kiểm tra, trò chơi dùng điểm chưa làm tròn. Có thể kết hợp các cách dưới đây.');
        for(const s of weak){
          const line=node(body,'div','qi-r-help');
          node(line,'b','',s.label+' · '+(s.goal<=s.need?'Nâng mục tiêu lên trên '+s.need:'Giữ mục tiêu trên '+s.need));
          for(const t of d.tips(s.id))node(line,'div','',t);
        }
      }
      title('Điều kiện mở đại điển');
      check('Đứng đầu '+(d.clan?'gia tộc':'tông môn'),d.head,d.head?'Ngươi':'Bắt buộc');
      check('Cảnh giới',d.realmOK,d.next.realm+' trở lên');
      note('Ngươi · '+d.player+(d.next.id==='dai_tong_mon'?'. Lão tổ đang tại vị cũng có thể đáp ứng yêu cầu cảnh giới này.':''));
      if(d.spring){
        const level=d.spring.level,need=qiRankGrades[d.next.id];
        check('Linh tuyền',level>=need,qiRankLabel(level)+' / '+qiRankLabel(need));
        if(level<need&&!d.spring.fixed)note(qiRankAdvice(d.spring));
      }
      check('Kho',d.balance>=d.next.cost,fmt(d.balance)+' / '+fmt(d.next.cost));
      check('Vị trí',d.here,d.here?'Đúng nơi':'Quay về');
      note('Bắt đầu tại '+d.location+' hoặc một chi nhánh đang hoạt động.'+(d.clan?' Chi phí thay đổi theo số người trong nhà.':''));
      
      if(!d.ready&&d.block&&d.head&&d.here&&d.passed>=d.hold&&d.realmOK&&d.balance>=d.next.cost&&!weak.length)note(d.block);
      note('Khi đủ điều kiện, chọn Nâng bậc → Mở đại điển. Đại điển kéo dài một năm và tiêu tốn '+fmt(d.next.cost)+' linh thạch từ kho.');
      title('Thay đổi ở bậc '+(d.pos+2)+' · '+d.next.name);
      benefitLine(d.pos+1,true);
      if(!d.clan)note('Thu nhập và bổng lộc tính bằng linh thạch, chưa cộng trừ các hiệu ứng.');
      if(d.bonus)note('Khi nâng bậc, nhận ngay '+d.bonus+' '+d.stat+', tối đa 100 điểm.');
    }
    function all(){
      note('Phải đồng thời đạt mọi chỉ số khi kết thúc các kỳ nghị sự liên tiếp. Chỉ người đứng đầu mới có thể nâng bậc. Không bắt buộc có danh hiệu.');
      if(d.spring){
        note(qiRankSiteText(d.spring));
        note('Xét điều kiện linh tuyền khi hành lễ. Các bậc đã đạt được giữ nguyên.');
        if(d.spring.fixed)note(qiRankAdvice(d.spring));
      }
      d.levels.forEach((l,i)=>{
        const box=node(body,'div','qi-r-level'+(d.pos===i?' current':''));
        node(box,'b','',(i+1)+' · '+l.name);
        node(box,'span','',d.pos===i?'Hiện tại':i===d.pos+1?'Kế tiếp':i<d.pos?'Trước đó':'Về sau');
        if(d.spring)note((l.rule?'Linh tuyền tối thiểu · ':'Bậc ban đầu · Linh tuyền thường gặp ')+qiRankLabel(qiRankGrades[l.id]));
        if(l.rule){
          const a=Object.entries(l.rule.min).map(([id,n])=>d.label(id)+' '+n).join(' · ');
          node(body,'div','qi-r-req',a+' trong '+l.rule.hold+' kỳ liên tiếp');
          note(l.realm+(l.id==='dai_tong_mon'?' (người đứng đầu hoặc lão tổ tại vị)':' trở lên')+' · '+fmt(l.cost)+' linh thạch từ kho · 1 năm');
        }
        benefitLine(i,false);
      });
      note('Mỗi chi nhánh đang hoạt động thêm một ô sản nghiệp. Mua thêm luống ở phủ đệ hoặc động phủ tông môn.'+(d.clan?' Chi phí đại điển tính theo số người hiện có trong nhà.':' Thu nhập và bổng lộc tính bằng linh thạch, chưa cộng trừ các hiệu ứng.'));
      if(d.bonus)note('Mỗi lần nâng bậc được thêm '+d.bonus+' '+d.stat+', tối đa 100 điểm.');
    }
    function titles(){
      note('Danh hiệu không bắt buộc. Mỗi danh hiệu nâng mục tiêu '+d.stat+'. Điểm thực tế dần tiến về mục tiêu đó mỗi năm.');
      const controls=node(body,'div','qi-r-tabs');
      for(const [label,flag,n] of [['Đang thực hiện',false,d.steps.length],['Đã đạt',true,d.done.length]]){
        const b=btn(controls,label+' ('+n+')',()=>{earned=flag;paint(2)},'qi-r-tab');
        b.setAttribute('aria-pressed',String(earned===flag));
      }
      if(!earned&&d.steps.length)note('Mỗi công trình chỉ được tính một hướng tại một thời điểm. Đổi hướng sẽ tính lại thời gian chưa hoàn tất. Danh hiệu đã đạt vẫn được giữ. Trò chơi kiểm tra mỗi năm một lần.');
      const list=earned?d.done:[...d.steps].sort((a,b)=>b.value/b.n-a.value/a.n);
      if(!list.length)note(earned?'Chưa đạt danh hiệu nào.':'Đã đạt mọi danh hiệu.');
      for(const r of list){
        const detail=safe('title condition',()=>d.titleInfo(r),{});
        const row=node(body,'div','qi-r-title');
        pair(row,r.name,earned?'✓':r.value+' / '+r.n+(detail.unit||''));
        if(detail.task)node(row,'div','',detail.task);
        if(!earned&&detail.hint)node(row,'small','',detail.hint);
        const bonus=detail.bonus??r.uyDanh;
        if(bonus)node(row,'small','qi-r-reward','+'+bonus+' '+d.stat+' mục tiêu'+(earned?(r.year>0?' · Đạt năm '+r.year:' · Từ kiếp trước'):''));
        if(earned&&r.desc){
          const more=node(row,'details');node(more,'summary','','Điển tích');node(more,'div','',r.desc);
        }
      }
    }
    function paint(i){
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      body.replaceChildren();[overview,all,titles][i]();dialog.scrollTop=0;body.scrollTop=0;
    }
    for(const [i,t] of [(d.next?'Bậc kế tiếp':'Bậc cao nhất'),'Mọi bậc','Danh hiệu'].entries()){
      if(i===2&&!items)break;
      buttons.push(btn(nav,t,()=>safe('tier page',()=>paint(i)),'qi-r-tab'));
    }
    paint(first);
  });
}
function qiSetupProgression(handle){
  const path='hud/screens/admin/AdminScreen',R=tt.React,h=R.createElement;
  if(!handle.patchable('hud/').some(p=>p.path===path&&p.names.includes('AdminHead')))return;
  handle.patch(path,'AdminHead',base=>function(props){
    const tree=base.apply(this,arguments),v=props.view;
    if(!live||!['sect','clan'].includes(v?.kind))return tree;
    return safe('tier guide',()=>{
      const a=tree.props.children;
      if(!Array.isArray(a))return tree;
      const ix=a.findIndex(x=>v.titles&&x?.props?.titles===v.titles);
      if(ix<0&&v.titles)return tree;
      const d=qiRankData(v);if(!d)return tree;
      function open(page){
        safe('open tier guide',()=>qiRankOpen(d,page));
      }
      const count=d.steps.length+d.done.length;
      const block=h('div',{className:'qi-r-entry',key:'qi-r-'+v.key},
        h('button',{type:'button',className:'qi-r-open',onClick:()=>open(0)},
          h('span',null,h('b',null,'Bậc '+(d.pos+1)+'/'+d.levels.length+' · '+qiRankPath(d)),
            h('small',null,qiRankStatus(d))),h('span',{'aria-hidden':true},'›')),
        count>0&&h('button',{type:'button',className:'qi-r-optional',onClick:()=>open(2)},
          h('span',null,'Danh hiệu tùy chọn'),h('span',null,d.done.length+' / '+count+' đã đạt  ›')));
      const rows=a.slice();
      if(ix>=0)rows[ix]=block;
      else {const p=a.findIndex(x=>x?.props?.className==='ql-cs-luoi');if(p<0)return tree;rows.splice(p,0,block)}
      return R.cloneElement(tree,{children:rows});
    },tree);
  });
}

// Keep each summary attached to its own Affairs view. Reading an effect must
// never tick a faction, roll for gifts or simulate a player action.
function qiEffSign(x,d=1){
  const a=rounded(Math.abs(x),d);
  return a==='0'?'0':(x>0?'+':'−')+a;
}
function qiEffDiplomacy(A){
  // Demand Submission uses a fixed divisor. Only combine identical rates.
  return A.ENVOY_ALLY_ODDS?.prestigeDiv===200&&A.ENVOY_PEACE_ODDS?.prestigeDiv===200&&A.MATCH_FAME_DIV===200;
}
function qiEffSummary(s,v){
  const x=s.value,A=tt.core['balance/admin'];
  if(!A||!Number.isFinite(x))return;
  if(s.stat==='prestige')return qiEffDiplomacy(A)?'Ngoại giao '+qiEffSign((x-50)/2)+' điểm':'Ngoại giao và quà tặng';
  if(s.stat==='power')return 'Sức mạnh '+rounded(x*.4,1)+' / 40';
  if(s.stat==='wealth'&&Number.isFinite(v.treasury?.net))return 'Thu ròng '+qiEffSign(v.treasury.net)+' linh thạch/năm';
  if(s.stat==='defense'){
    const st=tt.state().run?.admin?.[v.key];
    const extra=st&&tt.core['admin/goods']?.goodsDefense?.(st);
    if(Number.isFinite(extra)&&Number.isFinite(A.SIEGE_DEFENSE_MULT))
      return 'Thủ khi bị vây '+qiEffSign((x+extra)*A.SIEGE_DEFENSE_MULT);
  }
}
function qiEffTowns(ctx,k,st){
  const S=tt.core['admin/standing'];
  if(!S?.domainTowns||!S.giftPool)return;
  const towns=S.domainTowns(ctx,k,st);
  return towns.filter(id=>S.giftPool(ctx,id).length>0).map(id=>ctx.world.info(id).ten||'');
}
function qiEffData(v,s){
  return read((ctx,L)=>{
    const A=tt.core['balance/admin'],k=v.key,st=ctx.run.admin?.[k],id=s.stat,x=s.value;
    if(!A||!st||v.kind!==st.kind||v.role!==st.role||!Number.isFinite(x))return;
    const clan=v.kind==='clan',head=v.role==='head',goal=s.goal,info=L.infoOf(ctx,k);
    const rows=[],notes=[],weight=id==='power'?40:20;
    const pct=n=>rounded(100*n,1)+'%',num=n=>rounded(n,2),signed=n=>qiEffSign(n,1);
    const need=A.ASCEND_RULES?.[info?.tier]?.min?.[id];
    const loyalty=A.LOYALTY_POWER_GOAL;
    function score(n){
      // Read the raw score for every gate. Keep fractions just below a
      // threshold visible even if the native card rounds them up.
      const display=num(n),r=Number(display);
      if(n<r&&(r===need||(id==='prestige'&&r===A.SUBMIT_PRESTIGE)||
        (id==='power'&&r===loyalty?.high)||(id==='wealth'&&r===100)))return '<'+display;
      if(n>r&&id==='power'&&r===loyalty?.low)return '>'+display;
      return display;
    }
    const compare=Number.isFinite(goal)&&score(x)!==score(goal)&&id!=='wealth';
    function line(label,f){rows.push([label,f(x),compare?f(goal):null])}
    function field(label,a){rows.push([label,a,null])}
    const base=()=>line('Sức mạnh cơ bản',n=>num(n*weight/100)+' / '+weight);
    const note=t=>notes.push(t);
    if(id==='prestige'){
      const odds=qiEffDiplomacy(A),min=A.SUBMIT_PRESTIGE;
      if(odds)line('Ngoại giao',n=>signed((n-50)/2)+' điểm');
      if(Number.isFinite(min))line('Chiêu hàng ≥ '+min,n=>n>=min?'Đạt':'Thiếu');
      const rate=A.TRIBUTE_GIFT_CHANCE,cap=A.TRIBUTE_GIFT_MAX;
      const towns=head&&Number.isFinite(rate)?safe('town gift sources',()=>qiEffTowns(ctx,k,st)):null;
      const gifts=n=>pct(rate*(.5+n/100));
      if(head&&Number.isFinite(rate))line('Quà mỗi trấn mỗi năm',towns?.length===0?()=>'Không áp dụng':gifts);
      base();
      const growth=!clan&&v.self&&Number.isFinite(st.growth)&&Number.isFinite(v.self.rate);
      if(growth)line('Tốc độ phát triển',n=>'×'+rounded(.5+n/100,3));
      const match=clan&&tt.core['balance/family']?.CONCUBINE_ACCEPT;
      if(match&&Number.isFinite(match.prestige))line('Mai mối',n=>signed(n*match.prestige)+' điểm');
      if(odds)note('Cứ mỗi 2 điểm cao hơn hoặc thấp hơn 50, tỉ lệ kết minh, giảng hòa, '+(info?.place?.phai==='phat'?'':'liên hôn ')+'hoặc chiêu hàng tăng hoặc giảm 1 điểm phần trăm trước khi áp dụng giới hạn.');
      if(!head)note('Chỉ người đứng đầu mới được phái sứ giả và nhận quà hằng năm từ các trấn.');
      else if(towns){
        if(!towns.length)note((clan?'Không có trấn đủ điều kiện ở phủ đệ hay chi nhánh.':'Không có trấn đủ điều kiện trong lãnh địa tông môn.')+' Tỉ lệ tặng quà hằng năm của mỗi trấn đủ điều kiện sẽ là '+gifts(x)+(compare?' ('+gifts(goal)+' khi đạt mục tiêu)':'')+'.');
        else {
          const names=towns.length<=3&&towns.every(Boolean)?' · '+towns.join(', '):'';
          note(towns.length+' trấn đủ điều kiện'+(towns.length===1?'':'')+names+'. Mỗi trấn có thể tặng quà độc lập.'+(towns.length>cap?' Tối đa '+cap+' trấn tặng quà mỗi năm.':''));
        }
      }
      if(Number.isFinite(min))note('Chiêu hàng còn phụ thuộc vào khoảng cách, tương quan sức mạnh và tình trạng của thế lực kia.');
      if(growth)note('Tông môn ngươi sáng lập đã phát triển được '+pct(st.growth)+'.'+(st.growth>=1?' Đã đạt mức tối đa 100%.':' Chiêu mộ giúp tăng '+rounded(100*v.self.rate,2)+' điểm phần trăm mỗi năm, tối đa 100%.'));
      if(match&&Number.isFinite(match.prestige))note('Điểm cộng mai mối được cộng thẳng vào tỉ lệ chấp thuận trước khi xét tính cách và giới hạn.');
      if(v.titles?.done?.length)note('Danh hiệu đã đạt nâng mục tiêu. Lợi ích tính theo điểm hiện tại.');
    }else if(id==='power'){
      const b=loyalty;
      base();
      if(b)line('Mục tiêu trung thành của chư hầu',n=>signed(n>=b.high?b.highBonus:n<=b.low?b.lowBonus:0));
      const strength=v.stats.reduce((total,z)=>total+z.value*(z.stat==='power' ? .4 : .2),0);
      note((clan?'Nhân đinh đo sức mạnh của tộc nhân. ':'')+s.label+' chiếm 40% sức mạnh cơ bản. Mỗi chỉ số khác chiếm 20%. Tổng trước khi cộng thưởng từ bậc và người đứng đầu là '+num(strength)+' / 100.');
      if(b)note('Từ '+b.high+' điểm trở lên, mục tiêu trung thành của mỗi chư hầu tăng '+b.highBonus+'. Từ '+b.low+' điểm trở xuống, mục tiêu này giảm '+Math.abs(b.lowBonus)+'.');
    }else if(id==='defense'){
      const goods=tt.core['admin/goods']?.goodsDefense?.(st),chance=tt.core['admin/war_plot']?.catchChance;
      if(Number.isFinite(goods)){
        if(Number.isFinite(A.WAR_DEFENSE_MULT))line('Phòng thủ khi giao chiến',n=>signed((n+goods)*A.WAR_DEFENSE_MULT));
        if(Number.isFinite(A.SIEGE_DEFENSE_MULT))line('Giữ sơn môn',n=>signed((n+goods)*A.SIEGE_DEFENSE_MULT));
        note('Các mức cộng khi giao chiến và bị vây chỉ áp dụng cho bên thủ.'+(goods?' Hàng hóa trong kho cộng '+num(goods)+' vào '+s.label+' khi tính các mức cộng này.':' Tích trữ hàng hóa có thể tăng cả hai mức cộng.'));
      }
      if(chance)line('Bắt gián điệp',n=>pct(chance({defense:n})));
      base();
      if(chance)note('Tỉ lệ bắt gián điệp áp dụng khi trả tiền lục soát. Hàng hóa trong kho không tăng tỉ lệ này.');
    }else if(id==='wealth'){
      const full=L.pointsToStones?.(ctx,k,100),net=v.treasury?.net,stones=n=>qiRankNumber(n)+(Math.floor(n)===1?' linh thạch':' linh thạch');
      if(Number.isFinite(net))field('Thu ròng ước tính mỗi năm',signed(net)+' linh thạch');
      if(full>0&&Number.isFinite(st.treasury)){
        field('Đủ điểm tối đa khi có',stones(full));
        const spare=st.treasury-full;
        field(spare<0?'Còn thiếu để đạt 100':'Dư so với mức tối đa',stones(spare<0?Math.ceil(-spare):spare));
        note('Điểm tăng theo số linh thạch trong kho, tối đa 100. Phần linh thạch dư vẫn dùng được. Xu hướng trên thẻ tính cho cả kỳ nghị sự.');
      }
      base();
      if(A.DEBT_POWER)note('Nếu linh thạch trong kho và tiền bán hàng không đủ trả phí duy trì, ngươi mất '+A.DEBT_POWER+' '+v.stats.find(r=>r.stat==='power').label+' mỗi năm thiếu hụt.');
    }else return;
    if(Number.isFinite(need))line('Bậc kế tiếp ≥ '+need,n=>n>=need?'Đạt':'Thiếu');
    return {rows,notes,compare,now:score(x),goal:compare?score(goal):null};
  });
}
function qiEffPanel(v,s,d){
  const h=tt.React.createElement,cell=(type,t,key,props)=>h(type,{key,...props},t);
  const head=h('tr',null,cell('th',s.label+' · Hiệu ứng','title',{scope:'col'}),
    cell('th','Hiện tại '+d.now,'now',{scope:'col'}),d.compare&&cell('th','Mục tiêu '+d.goal,'goal',{scope:'col'}));
  const value=(t,i)=>cell('td',t,i,{className:t==='Thiếu'||t.startsWith('−')?'qi-eff-low':t==='Không áp dụng'?'qi-eff-off':''});
  const rows=d.rows.map(([name,now,goal],i)=>h('tr',{key:i},cell('th',name,0,{scope:'row'}),
    value(now,1),d.compare&&value(goal,2)));
  return h('section',{key:'effects-'+v.key+s.stat,className:'qi-eff','data-qi-stat':s.stat},
    h('table',{'aria-label':s.label+' · Hiệu ứng'+(d.compare?' hiện tại và khi đạt mục tiêu':'')},
      h('thead',null,head),h('tbody',null,rows)),
    ...d.notes.map((t,i)=>h('p',{key:i},t)));
}
function qiSetupEffects(handle){
  const path='hud/screens/admin/AdminScreen',R=tt.React;
  const hooks=handle.patchable('hud/').find(p=>p.path===path)?.names||[];
  const known=v=>['sect','clan'].includes(v?.kind);
  if(hooks.includes('StatSources'))handle.patch(path,'StatSources',base=>function(props){
    const tree=base.apply(this,arguments),{s,view:v}=props;
    if(!live||!known(v)||!s||!tree)return tree;
    return safe('score effects',()=>{
      const d=qiEffData(v,s);
      if(!d||!Array.isArray(tree.props.children))return tree;
      return R.cloneElement(tree,{key:'qi-'+v.key+s.stat,children:[qiEffPanel(v,s,d),...tree.props.children]});
    },tree);
  });
  if(!hooks.includes('StatCell')||!hooks.includes('AdminHead'))return;
  handle.patch(path,'AdminHead',base=>function(props){
    const tree=base.apply(this,arguments),v=props.view;
    if(!live||!known(v)||!Array.isArray(tree?.props.children))return tree;
    return safe('score summaries',()=>R.cloneElement(tree,{children:tree.props.children.map(grid=>{
      if(grid?.props?.className!=='ql-cs-luoi'||!Array.isArray(grid.props.children))return grid;
      return R.cloneElement(grid,{children:grid.props.children.map(el=>{
        const s=el?.props?.s;
        if(!s||!v.stats.includes(s))return el;
        const hint=qiEffSummary(s,v);
        return hint?R.cloneElement(el,{qiEffHint:hint}):el;
      })});
    })}),tree);
  });
  handle.patch(path,'StatCell',base=>function(props){
    const tree=base.apply(this,arguments);
    if(!live||!props.qiEffHint||!Array.isArray(tree?.props.children))return tree;
    return safe('score caption',()=>{
      const children=tree.props.children.slice();
      const i=children.findIndex(c=>c?.props?.className==='ql-vach');
      children.splice(i<0?children.length:i,0,R.createElement('span',{key:'hint',className:'qi-eff-hint'+(props.qiEffHint.includes('−')?' qi-eff-low':'')},props.qiEffHint));
      return R.cloneElement(tree,{children});
    },tree);
  });
}

const sheet = `
.kd-xuong .qi-auto-grade{display:flex;align-items:center;justify-content:space-between;gap:3px 9px;flex-wrap:wrap;margin:2px 0 4px}
.qi-auto-grade .ui-toggle{min-height:34px;font-weight:600;flex-shrink:0;margin:0}
.qi-auto-grade .hud-phu{flex:1 1 auto;min-width:0;text-align:right;line-height:1.25;overflow-wrap:anywhere}

.qi-unused-options{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:.94em;margin:3px 0}
.qi-unused-options>span{color:var(--muc-nhat,#63533c)}
.ql-cs .qi-eff-hint{display:block;flex-basis:100%;font-size:13px;font-weight:600;color:var(--ad-xanh);line-height:1.3;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;margin:1px 0 3px}
.ql-land .ql-cs .qi-eff-hint{margin:1px 0;font-size:12px}
.ql-dau .qi-eff{margin:0 0 10px;padding:0 0 6px;border-bottom:1px solid var(--vien-trong);line-height:1.35;overflow-wrap:anywhere}
.qi-eff table{width:100%;border-collapse:collapse;text-align:left;font-size:14px;font-variant-numeric:tabular-nums;color:var(--muc)}
.qi-eff th,.qi-eff td{padding:4px 5px;text-align:right}
.qi-eff th:first-child{text-align:left}
.qi-eff thead{color:var(--ad-xanh);border-bottom:1px solid var(--vien-trong)}
.qi-eff tbody th{font-weight:400}
.qi-eff tbody td:nth-child(2){font-weight:700;color:var(--ad-xanh)}
.qi-eff tbody tr:nth-child(odd){background:rgba(103,85,40,.07)}
.ql-nguon .qi-eff p{margin:5px 3px 3px;font-size:13px}
@media(max-width:370px){.qi-eff table,.ql-cs .qi-eff-hint{font-size:12px}.qi-eff th,.qi-eff td{padding:4px 2px}}
.ql-land:has(.qi-eff-hint) .ui-modal-body{overflow-y:auto;display:block}
.ql-land:has(.qi-eff-hint) .ql-body{display:block}
.ql-land:has(.qi-eff-hint) .ql-pane,.ql-land .ql-nguon:has(.qi-eff){overflow:visible;max-height:none}
.ql-land:has(.qi-eff-hint) .ql-ray{align-items:start}
.ql-phone .ql-nguon:has(.qi-eff){scroll-margin-top:184px}
.ql-wide .ql-nguon:has(.qi-eff){scroll-margin-top:94px}
.ql-land .ql-nguon:has(.qi-eff){scroll-margin-top:60px}
.ql-cs:has(.qi-eff-hint) .qi-eff-hint{text-wrap:balance}
.ql-phone .ql-cs:has(.qi-eff-hint){display:flex;flex-direction:column;align-items:stretch}
.ql-phone .ql-cs:has(.qi-eff-hint) .ql-vach{margin-top:auto}
@media(max-width:370px){.ql-phone .ql-nguon:has(.qi-eff){scroll-margin-top:210px}}
.ql-cs .qi-eff-hint.qi-eff-low,.qi-eff tbody tr td.qi-eff-low{color:var(--chu-do)}
.qi-eff tbody tr td.qi-eff-off{color:var(--muc-nhat);font-weight:400}

.ql-dau .qi-r-entry{margin:6px 0 7px;font-size:14px;line-height:1.25;min-width:0;font-variant-numeric:tabular-nums}
.qi-r-entry .qi-r-open,.qi-r-entry .qi-r-optional{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;border:1px solid #ad9c7b;border-radius:0;text-align:left;padding:7px 10px;box-shadow:none;cursor:pointer;white-space:normal;color:#263f35;background:#f5f4e6;font:inherit;min-height:38px;overflow-wrap:anywhere}
.qi-r-entry .qi-r-open{border-left:3px solid #285d4e;background:#e2e9dc}
.qi-r-entry .qi-r-open small{display:block;font-size:13px;color:#423929;margin-top:3px}
.qi-r-open>span+span{font-size:21px}
.qi-r-entry .qi-r-optional{border-top:0;background:#fff3;color:#5b4832;font-size:13px}
.qi-r-optional>span:first-child{font-weight:bold}
.qi-r-entry button:active{background:#d5d4bc}
dialog.qi-popup.qi-ranks{box-sizing:border-box;width:min(446px,calc(100vw - 14px));max-height:min(90dvh,805px);background:#f6f0de;padding:12px 14px 14px;text-align:left;overscroll-behavior:contain;font-size:14px;line-height:1.38;color:#302a22;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
dialog.qi-popup.qi-ranks[open]{display:flex;flex-direction:column;overflow:hidden}
.qi-ranks *{box-sizing:border-box}
.qi-ranks>.qi-popup-head{flex:none;gap:8px;min-width:0}
.qi-ranks>.qi-popup-head b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qi-ranks>.qi-popup-head+div{min-height:0;display:flex;flex-direction:column}
.qi-r-tabs{display:flex;gap:5px;margin:4px 0 8px;flex:none}
.qi-r-tab{flex:1;padding:6px 3px;font:inherit;font-weight:bold;min-height:39px;min-width:0;background:#fff5;color:#584729;box-shadow:none;border:1px solid #b6a87f;border-radius:3px;cursor:pointer;white-space:normal}
.qi-r-tab[aria-pressed=true]{color:#fffae8;background:#275c4b;border-color:#275c4b}
.qi-r-body{overflow:auto;scrollbar-width:thin;min-height:0;overscroll-behavior:contain;touch-action:pan-y;padding-right:2px;padding-bottom:4px}
.qi-r-body .qi-r-lead{padding:6px 0 0;font-size:18px;line-height:1.3;color:#513421}
.qi-r-count{font-size:13px;color:#245445;font-weight:bold}
.qi-r-heading,.qi-r-level{font-size:15px;color:#7f3424;border-bottom:1px solid #b29e74;padding:5px 0;margin:9px 0 5px;font-weight:bold}
.qi-r-note,.qi-r-body small{font-size:13px;color:#584e40;line-height:1.37;display:block;margin:4px 0 7px}
.qi-r-pair,.qi-r-level{display:flex;justify-content:space-between;align-items:baseline;gap:4px 12px}
.qi-r-pair{padding:3px 0}
.qi-r-pair>b{text-align:right;min-width:0}
.qi-r-body .met{color:#1a5c49}.qi-r-body .missing{color:#933525}
.qi-r-body .met>span,.qi-r-body .missing>span,.qi-r-stat span{font-weight:bold}
.qi-r-stat{padding:3px 0}
.qi-r-track{height:5px;background:#ddd2b9;border-radius:1px;overflow:hidden}
.qi-r-track i{display:block;height:100%;background:currentColor}
.qi-r-stat small{margin:2px 0}
.qi-r-help,.qi-r-benefits{padding:6px 9px;background:#ece7d5;border-left:3px solid #8a7654;margin:6px 0}
.qi-r-help div{margin:4px 0;font-size:13px}
.qi-r-benefits{font-size:13px;border-left-color:#7a9180}
.qi-r-benefits .qi-r-pair{padding:1px 0}
.qi-r-level span{font-weight:normal;font-size:13px}
.qi-r-level.current{background:#dee7d7;color:#194c3c;padding:6px}
.qi-r-title{padding:6px 0;border-top:1px solid #beac89}
.qi-r-title>.qi-r-pair{font-weight:bold;color:#723621}
.qi-r-title>.qi-r-pair b{white-space:nowrap;flex:none;color:#362b1d}
.qi-r-title small{margin:3px 0}
.qi-r-title .qi-r-reward{color:#205848;font-weight:bold}
.qi-r-title details{font-size:13px}
.qi-r-title summary{cursor:pointer;padding:4px 0;text-decoration:underline}
@media(max-height:520px){dialog.qi-popup.qi-ranks{max-height:96dvh;padding:6px 12px 9px}.qi-ranks>.qi-popup-head{padding-bottom:0}.qi-r-tab{min-height:34px}.qi-r-tabs{margin:3px 0}}

.ql-dong-dau .qi-trust-open{display:inline-flex;align-items:center;justify-content:center;gap:5px;color:var(--muc,#302e26);font:inherit;min-height:34px;padding:3px 7px;background:#fff5;box-shadow:none;border:1px solid #9c815d99;border-radius:4px;cursor:pointer;white-space:nowrap}
.qi-trust-open>span:last-child{font-size:19px;line-height:1;color:#805727}
dialog.qi-vote-pop{background:#f5efdc;color:#322d24;width:min(465px,calc(100vw - 16px));padding:0 15px 15px;overflow-y:auto;overscroll-behavior:contain;font-size:14px;line-height:1.38;touch-action:pan-y;max-height:min(90dvh,800px);scrollbar-width:thin;text-align:left}
.qi-vote-pop .qi-popup-head{position:sticky;top:0;z-index:2;background:#f5efdc;padding:10px 0 6px;gap:7px;border-bottom:1px solid #ac906972}
.qi-vote-pop .qi-popup-head b{min-width:0;overflow-wrap:anywhere}
.qi-vote-pop *{box-sizing:border-box}
.qi-vote-pop .qi-v-count,.qi-v-score,.qi-v-brief,.qi-v-pair{display:flex;gap:4px 10px;flex-wrap:wrap;justify-content:space-between;align-items:center}
.qi-v-score{gap:0 9px;justify-content:start}
.qi-v-score>b{font-size:23px;font-variant-numeric:tabular-nums}
.qi-v-score>span{font-weight:600;font-size:14px}
.qi-v-count{margin:9px 0 5px}
.qi-v-year,.qi-v-brief,.qi-v-who span{color:#60523d;font-size:13px}
.qi-v-bar{background:#d7c9ac;height:7px;position:relative;border-radius:3px;margin:5px 0 7px}
.qi-v-bar:before,.qi-v-bar:after{content:'';position:absolute;left:0;top:0;height:100%;width:var(--qy);border-radius:3px;background:#316052}
.qi-v-bar:after{width:2px;background:#83291d;top:-2px;height:11px;left:calc(var(--qm) - 2px);border-radius:0}
.qi-v-good{color:#195845}.qi-v-danger{color:#8d2820}.qi-v-amber{color:#8d5109}
.qi-v-tabs,.qi-v-choices,.qi-v-ctls{display:flex;gap:5px;margin:12px 0 4px}
.qi-v-tab,.qi-v-choice,.qi-v-pay,.qi-v-cancel{font:inherit;font-weight:600;line-height:1.2;cursor:pointer;min-width:0;flex:1;min-height:40px;color:#56452d;background:#fff7;border:1px solid #baa989;border-radius:4px;padding:4px 2px;white-space:normal;box-shadow:none}
.qi-v-tab[aria-pressed=true],.qi-v-choice[aria-pressed=true],.qi-v-pay{color:#fff9e7;background:#24584b;border-color:#24584b}
.qi-v-pay{flex:2;min-height:44px}.qi-v-pay:disabled{opacity:.5;cursor:default}
.qi-v-choice{font-size:17px;min-height:53px}
.qi-v-choice>span{display:block;font-size:13px;margin-top:3px;font-weight:400}
.qi-v-heading{margin-top:13px;font-size:13px;font-weight:bold;color:#7a3322;border-bottom:1px solid #ae976e;padding-bottom:5px}
dialog.qi-popup.qi-vote-pop{padding-top:0;background:#f5efdc}
.qi-v-body{--qi-score:48px;--qi-vote:73px;--qi-info:40px;--qi-space:6px}
.qi-v-key,.qi-v-primary{display:grid;grid-template-columns:minmax(0,1fr) var(--qi-score) var(--qi-vote);align-items:center;gap:var(--qi-space)}
.qi-v-key{grid-template-columns:minmax(0,1fr) var(--qi-score) var(--qi-vote) var(--qi-info);color:#675137;font-size:12px;font-weight:600;margin-top:11px;padding:0 0 6px;border-bottom:1px solid #ae976e}
.qi-v-key span:nth-child(2){white-space:nowrap}
.qi-v-key span:not(:first-child),.qi-v-num,.qi-v-state{text-align:center}
.qi-v-person{border-bottom:1px solid #a68f645c;display:grid;grid-template-columns:minmax(0,1fr) var(--qi-info);align-items:center;gap:0 var(--qi-space)}
.qi-v-person .qi-v-primary,.qi-v-person .qi-v-info{min-height:49px;min-width:0;width:100%;font:inherit;color:inherit;white-space:normal;text-align:left;padding:5px 0;cursor:pointer;background:none;border:0;border-radius:4px;box-shadow:none}
.qi-v-person .qi-v-info{display:grid;place-items:center;align-self:stretch}
.qi-v-info>span{display:block;position:relative;width:21px;height:21px;border:1px solid #a58c67;border-radius:50%;color:#715331}
.qi-v-info>span:before,.qi-v-info>span:after{content:'';position:absolute;left:8px;top:4px;width:3px;height:3px;border-radius:50%;background:currentColor}
.qi-v-info>span:after{top:8px;height:7px;border-radius:1px}
.qi-v-info[aria-expanded=true]>span{color:#fff9e7;background:#765637;border-color:#765637}
.qi-v-who span,.qi-v-who b{display:block;overflow-wrap:anywhere;line-height:1.32}
.qi-v-near .qi-v-who b{color:#1f594a;text-decoration:underline;text-decoration-color:#21665170;text-underline-offset:2px}
.qi-v-primary.qi-v-return,.qi-v-person button:active{background:#27664d13}
.qi-v-state{font-size:13px;font-weight:600}
.qi-v-num{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.qi-v-extra{grid-column:1/-1}
.qi-v-extra[hidden]{display:none}
.ppl-card-info .qi-v-live{display:block;margin-top:5px;font-weight:600;font-size:13px;line-height:1.35;color:#195845;white-space:normal;background:#24584b0c;border-left:2px solid #356858;padding:4px 6px}
.qi-v-extra,.qi-v-quote,.qi-v-alert,.qi-v-receipt{padding:8px 10px;background:#fff8;border-left:3px solid #a78142;line-height:1.5;margin:5px 0 8px;overflow-wrap:anywhere}
.qi-v-extra{margin-top:0;font-size:13px}
.qi-v-quote{margin-top:12px}
.qi-v-quote b{font-size:16px}
.qi-v-quote div,.qi-v-extra>div+div{margin-top:3px}
.qi-v-alert{color:#85291f;background:#983c2710;border-color:#973d2b}
.qi-v-receipt{color:#174d3d;background:#25584410;border-color:#36584c}
.qi-v-pair{border-bottom:1px solid #a68f643e;padding:6px 0}
.qi-v-detail{font-size:14px;line-height:1.43;margin:9px 0 0;overflow-wrap:anywhere}
.qi-v-body>.qi-v-brief{margin-top:8px}
@media(max-width:360px){.qi-v-tab{font-size:13px}.qi-v-body{--qi-space:3px;--qi-score:42px;--qi-vote:66px;--qi-info:36px}.qi-v-key{font-size:11px}.qi-vote-pop .qi-v-brief{font-size:12px}.qi-vote-pop .qi-v-count{gap:0 5px}}

.qi-fund{margin:7px 0;padding:7px 9px;font-size:calc(13px * var(--co-chu,1));line-height:1.3;color:var(--muc);border:1px solid var(--vien-hud);border-top:2px solid var(--ngoc-luc);background:rgba(var(--ui-paper-rgb),.72);text-align:left;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.qi-fund-title{display:flex;justify-content:space-between;flex-wrap:wrap;gap:0 6px;font-size:1.1em}
.qi-fund-title b,.qi-fund-status{color:var(--ngoc-luc)}
.qi-fund-rates,.qi-fund-balance,.qi-fund-cost,.qi-fund-status{margin-top:3px}
.qi-fund-cost strong,.qi-fund-balance strong{color:var(--chu-do)}
.qi-fund .qi-fund-row{display:flex;align-items:stretch;gap:5px;margin-top:5px}
.qi-fund .qi-fund-row button{display:flex;flex:1 1 0;min-width:0;max-width:none;min-height:36px;height:auto;flex-direction:column;align-items:center;justify-content:center;text-align:center;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--vien-hud);background:rgba(var(--ui-paper-rgb),.92);font:inherit;line-height:1.18;padding:4px 2px;color:var(--muc);cursor:pointer;touch-action:manipulation}
.qi-fund .qi-fund-row button:disabled{opacity:.65;cursor:default}
.qi-fund .qi-fund-row button[aria-pressed=true]{color:var(--ngoc-luc);border-color:currentColor;background:rgba(var(--ui-jade-rgb),.09);font-weight:bold}
.qi-fund .qi-fund-row button.qi-fund-confirm{color:#fff5dc;background:var(--chu-do);border-color:var(--chu-do);font-weight:bold}
.qi-fund .qi-fund-row button:enabled:active{box-shadow:inset 0 0 0 1px currentColor}
fieldset.qi-eye-native{min-inline-size:0}
.qi-eye-native .dp-quy{flex-wrap:wrap;gap:5px}
.qi-eye-native .dp-quy-tin{flex:1 1 160px}
.qi-eye-native .dp-quy-nut{flex:0 1 auto;min-width:0;flex-wrap:wrap;gap:5px}
@media(max-width:520px){
  .qi-eye-native .dp-quy-tin,.qi-eye-native .dp-quy-nut,.qi-eye-native .dp-quy-nut>span{flex-basis:100%}
  .qi-eye-native .dp-quy-nut .ui-segmented{width:100%;box-sizing:border-box}
  .qi-eye-native .dp-quy-nut button{white-space:normal;height:auto;min-height:32px}
  .qi-eye-native .dp-quy-nut>button{flex:1 1 auto}
}
.qi-fund-rates span{display:inline-block}

.qi-cave-plan{margin:0 0 6px;line-height:1.25;color:var(--muc,#302e26);font-size:.97em}
.qi-cave-plan .qi-cave-check{display:flex;gap:7px;align-items:center;min-height:35px;white-space:normal;cursor:pointer;touch-action:manipulation}
.qi-cave-plan .qi-cave-check span{min-width:0;overflow-wrap:anywhere}
.qi-cave-plan .qi-cave-check:focus-within{outline:1px solid currentColor}
.qi-cave-plan small{display:block;line-height:1.25;font-size:.91em;color:var(--muc-nhat,#685741);margin:3px 0}
.qi-cave-plan .qi-cave-sites{background:#245f4810;border-left:3px solid #35634e;padding:0 8px;color:#1e513f}
.qi-cave-sites summary{cursor:pointer;font-weight:600;line-height:1.28;padding:8px 0}
.qi-cave-sites>div{display:flex;flex-flow:column;line-height:1.32;overflow-wrap:anywhere;border-top:1px solid #41655544;padding:5px 0;font-size:.94em}
.qi-cave-sites span{color:var(--muc,#302e26);font-variant-numeric:tabular-nums}
.qi-cave-sites small{padding:0 0 7px}
.qi-cave-fill{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.qi-cave-fill button{font:inherit;border:1px solid currentColor;background:#2868420a;color:#1e5846;min-height:36px;padding:3px 8px;cursor:pointer;touch-action:manipulation}
.qi-cave-fill button:disabled{opacity:.55}
.qi-cave-plan [role=status]{color:#1d5139}
.qi-cave-plan .chu-do{color:#862e21}

.qi-shared{display:flex;align-items:center;justify-content:space-between;gap:5px 8px;flex-wrap:wrap;margin:2px 0 6px;font-size:calc(13px * var(--co-chu,1));color:var(--muc);line-height:1.3}
.qi-shared [role=group]{display:flex;gap:4px}
.qi-shared button{font:inherit;min-height:35px;padding:4px 10px;border:1px solid var(--vien-hud);color:inherit;background:transparent;cursor:pointer}
.qi-shared button[aria-pressed=true]{color:var(--ngoc-luc);border-color:currentColor;background:rgba(var(--ui-jade-rgb),.08);font-weight:700}
.qi-shared summary{cursor:pointer;padding:7px 2px;color:var(--muc-nhat)}
.qi-shared details[open],.qi-shared small{flex-basis:100%}
.qi-shared-sites{max-height:17vh;overflow:auto;padding:3px 5px;background:rgba(var(--ui-jade-rgb),.06);overflow-wrap:anywhere}
.qi-shared-sites div{padding:2px}
.qi-shared small{color:var(--chu-do);font-size:inherit}
.qi-shared-detail{font-size:calc(13px * var(--co-chu,1));line-height:1.3;color:var(--ngoc-luc);padding:3px 0 6px;overflow-wrap:anywhere}

.qi-prep{margin:7px 0;border:1px solid var(--vien-hud);border-top:2px solid var(--ngoc-luc);background:rgba(var(--ui-paper-rgb),.7);font-size:calc(13px * var(--co-chu,1));line-height:1.26;color:var(--muc);overflow-wrap:anywhere}
.qi-prep-heading,.qi-prep-name{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;column-gap:.35em}
.qi-prep-heading{color:var(--muc);padding:6px 8px;background:rgba(var(--ui-jade-rgb),.085)}
.qi-prep-heading strong{font-size:1.06em}
.qi-prep-heading span,.qi-prep-name span,.qi-prep-state,.qi-prep-notes,.qi-prep-time{font-size:.94em}
.qi-prep-name span{color:var(--muc-nhat);white-space:normal}
.qi-prep-row,.qi-prep details{border-top:1px solid var(--vien-hud)}
.qi-prep-row,.qi-prep summary{display:grid;grid-template-columns:1em minmax(0,1fr) auto;gap:5px;align-items:center;padding:6px 8px}
.qi-prep-row .qi-prep-mark,.qi-prep-tech .qi-prep-mark{align-self:start;text-align:center}
.qi-prep-mark,.qi-prep-better,.qi-prep-state{color:var(--chu-do)}
.qi-prep-state,.qi-prep-better{display:block;margin-top:2px}
.qi-prep [data-ready=true] .qi-prep-mark,.qi-prep [data-ready=true] .qi-prep-state{color:color-mix(in srgb,var(--ngoc-luc) 78%,var(--muc))}
.qi-prep button{color:var(--ngoc-luc);background:rgba(var(--ui-jade-rgb),.065);border:1px solid currentColor;font:inherit;font-weight:700;min-height:36px;min-width:54px;padding:3px 6px;cursor:pointer}
.qi-prep button:active{background:var(--ngoc-luc);color:var(--giay)}
.qi-prep summary{cursor:pointer;list-style:none;min-height:34px}
.qi-prep summary::-webkit-details-marker{display:none}
.qi-prep summary:after{content:'›';font-size:1.2em;color:var(--muc-nhat)}
.qi-prep details[open] summary:after{transform:rotate(90deg)}
.qi-prep .qi-prep-aid summary{grid-template-columns:minmax(0,1fr) auto;font-size:.94em}
.qi-prep-notes,.qi-prep-time{padding:0 8px 7px}
.qi-prep-notes div+div{margin-top:4px}
.qi-prep-time{padding-top:5px}

.hud-phai>.hud-khung:not([data-ui]):has(>.qi-place-filters){overflow-x:hidden;overflow-y:auto}
.qi-place-filters{margin:0 0 6px;max-width:100%;min-width:0}
.qi-place-top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:end}
.qi-place-filters .hud-phu{display:block;margin:0 0 2px;line-height:1.25}
.qi-place-filters .ui-select{width:100%;max-width:100%;min-height:34px;box-sizing:border-box;justify-content:space-between}
.qi-place-filters .ui-select-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.qi-place-note{display:flex;align-items:center;justify-content:space-between;gap:2px 6px;margin-top:5px;color:var(--chu-phu,#645e50);font-size:.9em;line-height:1.3}
.qi-place-note .qi-place-reset{padding:4px 7px;min-height:31px;white-space:nowrap;font:inherit;color:#76271e}
.qi-place-results,.qi-no-places{font-size:.96em;margin:5px 0;background:#285d4f0c;border:1px solid #285d4f55;color:#205b49}
.qi-place-results>summary,.qi-no-places{cursor:pointer;padding:6px 8px;font-weight:600;line-height:1.35}
.qi-no-places{color:#793425;border-color:#79342555;cursor:auto}
.qi-place-list{max-height:min(24vh,170px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.qi-place-list button{font:inherit;color:var(--muc,#302e26);background:transparent;box-shadow:none;display:flex;justify-content:space-between;gap:6px;align-items:center;width:100%;min-height:36px;padding:5px 9px;text-align:left;border:0;border-top:1px solid #285d4f33}
.qi-place-list button:active{background:#285d4f22}
.qi-place-list button b{color:#805208;white-space:nowrap}
.qi-place-filters{--qi-ink:var(--muc,#302e26);--qi-line:#87796470;--qi-yes:#205b49;--qi-no:#852921;--qi-sheet:#fffbf58c}
.qi-place-filters .qi-place-top{gap:5px 8px}
.qi-place-filters .qi-nearby button.ui-select.ui-field-sm{min-height:38px}
.qi-place-filters :is(.qi-chooser,.qi-picker button,.qi-match-mode button,.qi-rule){min-width:0;font:inherit;color:var(--qi-ink);background:var(--qi-sheet);border:1px solid var(--qi-line);box-shadow:none;box-sizing:border-box;min-height:38px;cursor:pointer;line-height:1.2}
.qi-place-filters .qi-chooser{padding:4px 7px;display:flex;align-items:center;text-align:left;gap:5px;align-self:stretch;justify-content:space-between}
.qi-place-filters .qi-chooser:first-of-type{align-self:end}
.qi-place-filters .qi-chooser b{margin-left:auto;font-size:.9em;color:var(--qi-yes)}
.qi-place-filters .qi-chooser:after{content:"";display:block;width:5px;height:5px;flex:none;margin:0 3px 3px 0;border:solid var(--qi-no);border-width:0 1px 1px 0;transform:rotate(45deg)}
.qi-place-filters .qi-chooser[aria-expanded=true]{border-color:var(--qi-no);color:var(--qi-no);background:#8529210b;font-weight:bold}
.qi-place-filters .qi-chooser[aria-expanded=true]:after{transform:rotate(225deg);margin-block:3px 0}
.qi-place-filters .qi-picker{margin-top:5px;border:1px solid var(--qi-line);background:#fff9ec75}
.qi-place-filters .qi-pick-info{display:flex;gap:6px;justify-content:space-between;align-items:center;background:#8d6e400e;padding:3px 5px 3px 9px;font-size:.94em}
.qi-place-filters .qi-pick-info b+b{margin-left:5px}
.qi-place-filters .qi-pick-info small{color:var(--qi-yes);font-size:.96em;text-align:center;line-height:1.15}
.qi-place-filters .qi-pick-row button::before{content:"";display:block;box-sizing:border-box}
.qi-place-filters .qi-pick-row .qi-yes::before{width:8px;height:15px;border:solid currentColor;border-width:0 2.5px 2.5px 0;transform:translateY(-2px) rotate(45deg)}
.qi-place-filters .qi-pick-row .qi-no::before{width:17px;height:17px;transform:rotate(45deg);background:linear-gradient(currentColor,currentColor) center / 100% 2.5px no-repeat,linear-gradient(currentColor,currentColor) center / 2.5px 100% no-repeat}
.qi-place-filters .qi-pick-info button{min-height:32px;color:var(--qi-no);padding:3px 10px}
.qi-place-filters .qi-picker input{width:calc(100% - 12px);margin:3px 6px 6px;padding:5px 7px;min-height:36px;font:inherit;color:var(--qi-ink);background:#fffaf2;border:1px solid var(--qi-line);box-sizing:border-box}
.qi-place-filters .qi-pick-list{overflow:auto;max-height:min(28vh,229px);overscroll-behavior:contain;touch-action:pan-y}
.qi-place-filters .qi-checking{padding:7px}
.qi-place-filters .qi-pick-row{display:grid;grid-template-columns:minmax(0,1fr) auto 41px 41px;gap:5px;align-items:center;padding:3px 5px 3px 9px;border-top:1px solid #87796448;text-align:left;line-height:1.25}
.qi-place-filters .qi-pick-row span{overflow-wrap:anywhere}
.qi-place-filters .qi-pick-row small{color:var(--chu-phu,#645e50);padding-right:4px;font-size:.9em}
.qi-place-filters .qi-pick-row button{display:grid;place-items:center;font-size:0;padding:3px}
.qi-place-filters :is(.qi-picker,.qi-active-rules) .qi-yes{color:var(--qi-yes)}
.qi-place-filters :is(.qi-picker,.qi-active-rules) .qi-no{color:var(--qi-no)}
.qi-place-filters .qi-picker .qi-yes[aria-pressed=true],.qi-place-filters .qi-match-mode button[aria-pressed=true]{color:#fff;background:var(--qi-yes);border-color:var(--qi-yes)}
.qi-place-filters .qi-picker .qi-no[aria-pressed=true]{color:#fff;background:var(--qi-no);border-color:var(--qi-no)}
.qi-place-filters .qi-active-rules{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.qi-place-filters .qi-active-rules .qi-rule{font-size:.93em;min-height:32px;padding:4px 7px;border-color:currentColor;max-width:100%;overflow-wrap:anywhere}
.qi-place-filters .qi-match-mode{display:flex;align-items:center;margin-top:5px;font-size:.94em;line-height:1.2}
.qi-place-filters .qi-match-mode button{min-height:34px;min-width:45px;padding:3px 7px}
.qi-place-filters .qi-match-mode button:first-of-type{margin-left:auto}

.ql-hang-nut.qi-treasury{flex-wrap:wrap;align-items:center;gap:3px 8px;margin-bottom:8px}
.qi-treasury .estate-tend{margin:0 0 0 auto}
.qi-treasury .ui-toggle{font-weight:600;min-height:34px}
.qi-treasury .qi-tend-note{flex-basis:100%;margin:0;line-height:1.32;font-size:.95em}


.fd-body .qi-manor-score{padding:7px 9px;margin:0 0 10px;background:#99825a12;border-inline-start:3px solid #988355;font-size:.94em;line-height:1.4}
.qi-manor-score>b{color:var(--chu-do,#782721)}
.qi-site-score{display:grid;grid-template-columns:5em 1fr;align-items:center;gap:2px;margin:3px 0}
.qi-site-stars .qi-score{display:flex;align-items:center;flex-wrap:wrap;gap:1px 7px}
.qi-site-stars svg{flex:none;width:80px;height:16px}
.qi-site-stars strong{color:#205b49;font-size:13px;white-space:nowrap}
.qi-site-score:is([data-stars="1"],[data-stars="2"]) strong{color:#852d20}
.qi-manor-score small{display:block;color:var(--chu-phu,#685c48);line-height:1.3}


.qi-jobs{display:flex;flex-wrap:wrap;gap:3px;margin:3px 0 1px}
.ql-dong .qi-job{display:inline-block;max-width:100%;box-sizing:border-box;white-space:normal;overflow-wrap:anywhere;color:var(--chu-do,#8c321e);background:color-mix(in srgb,currentColor 7%,transparent);border-inline-start:2px solid currentColor;padding:1px 6px;font-size:.79rem;font-weight:600;line-height:1.35}
.ql-dong .qi-job[data-role=current]{color:var(--ad-xanh,#26734c)}
.ql-dong .qi-job[data-role=duty]{color:var(--muc,#604e2d)}
.qi-tribute-controls{display:flex;align-items:center;gap:6px;container-type:inline-size;container-name:tribute}
.qi-tribute-controls .dg-cong{margin:0;flex:1;min-width:0}
.dg-chu-hau .qi-tribute-controls span.qi-tribute-help{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;box-sizing:border-box;font:inherit;font-weight:600;font-size:.82rem;line-height:1.2;min-width:32px;min-height:34px;width:auto;height:auto;padding:2px 3px 2px 0;border:0;border-radius:0;background:none;color:var(--chu-do,#802a20);cursor:help;touch-action:manipulation}
.qi-tribute-help svg{flex:none}.qi-tribute-help>*{pointer-events:none}
.qi-tribute-help:focus-visible{outline:2px solid currentColor}
@container tribute (max-width:285px){.qi-tribute-help span{display:none}}
.qi-tribute-tip{width:min(336px,calc(100vw - 40px));max-width:100%;overflow-wrap:anywhere;line-height:1.35;white-space:normal}
.qi-tribute-tip>b{display:block;margin-bottom:3px;font-size:1.08em}
.qi-tribute-tip table{width:100%;margin:5px 0;border-collapse:collapse;font:inherit;font-variant-numeric:tabular-nums}
.qi-tribute-tip th,.qi-tribute-tip td{text-align:right;padding:3px 2px;background:none;border:0;border-bottom:1px solid #fff3;color:inherit}
.qi-tribute-tip thead th{vertical-align:bottom}
.qi-tribute-tip thead span{display:block;font-size:.95em;font-weight:400}
.qi-tribute-tip th:first-child{text-align:left}
.qi-tribute-tip tr[aria-current]{background:#ffffff1e;font-weight:700;color:#f7d391}


.ui-trade-quantity .bo-dem>.qi-store-count{box-sizing:border-box;min-width:0;height:max(34px,var(--h-sm,30px));padding:1px 3px;border:1px solid var(--vien-muc,#947853);border-radius:3px;appearance:none;background:var(--nen-hud,#fffbef);color:var(--muc,#302e26);font:inherit;font-size:max(16px,1em);font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums;text-align:center;user-select:text;-webkit-user-select:text;touch-action:manipulation}
.ui-trade-quantity .bo-dem>.qi-store-count:focus{outline:2px solid var(--ngoc-luc,#28644b);outline-offset:-2px}
.ui-trade-quantity .bo-dem>.qi-store-count[aria-invalid=true]{outline:2px solid var(--chu-do,#913724);outline-offset:-2px}
.ui-trade-detail-actions .qi-count-error{color:var(--chu-do,#913724);font-size:.88em;line-height:1.2;overflow-wrap:anywhere}
.ui-trade-detail-controls>.ui-trade-detail-actions:has(.qi-count-error){flex-basis:100%}
.ui-trade-detail:has(.qi-store-count) .ui-trade-detail-info{isolation:isolate}
.ui-trade-quantity .bo-dem:has(.qi-store-count){min-width:0;max-width:100%;box-sizing:border-box;margin-left:0}
@media(orientation:landscape) and (max-height:520px) and (min-width:600px){
  .ui-trade-detail-controls:has(.qi-store-count){display:block;position:sticky;bottom:0;background:var(--giay);padding-top:3px}
  .ui-trade-detail-controls:has(.qi-store-count) .ui-trade-detail-actions{position:static;border-top:0;padding:0}
  .ui-trade-quantity:has(.qi-store-count){margin-top:0}
  .ui-trade-quantity:has(.qi-store-count) .ui-trade-quantity-label{display:none}
  .ui-trade-quantity .bo-dem:has(.qi-store-count){gap:2px}
  .ui-trade-quantity .bo-dem:has(.qi-store-count)>button.nut-nho{padding:0 4px}
}
/* The soft keyboard can leave less than the game's minimum grid height. */
@media(max-width:599px) and (max-height:610px){
  .ui-trade-content.has-selection:has(.qi-store-count){grid-template-rows:minmax(0,1fr) minmax(0,min(42dvh,100%));row-gap:0}
  .ui-trade-detail:has(.qi-store-count){min-height:0;max-height:none;padding-top:0}
  .ui-trade-detail:has(.qi-store-count) .ui-trade-detail-info{overflow-y:auto;flex:1 1 auto;min-height:0;padding-bottom:0}
  .ui-trade-detail-controls:has(.qi-store-count){padding-top:2px}
  .ui-trade:has(.qi-store-count)>.ui-modal-footer{display:none}
  .ui-trade:has(.qi-store-count) .ui-trade-quantity,.ui-trade:has(.qi-store-count) .ui-trade-detail-actions{margin-top:2px}
}
@media(max-width:599px) and (max-height:455px){
  .ui-trade-body:has(.qi-store-count) .ui-trade-filters{display:none}
}

.km-tieu-de-trai:has(>.qi-set-switch){flex-wrap:wrap;min-width:0;flex:1 1 auto;max-width:100%}
.hud-khung .km-tieu-de-trai .qi-set-rename{display:inline-flex;align-items:center;justify-content:center;padding:3px 9px;min-height:30px;font-size:calc(12px * var(--co-chu,1));letter-spacing:0;margin:0;cursor:pointer}
.km-tieu-de-trai:has(>.qi-has-names) .qi-set-rename{margin-left:auto}
.km-tieu-de-trai:has(>.qi-has-names) .km-ky-hieu-nut{margin-left:0}
.km-tieu-de-trai .qi-set-switch.qi-has-names{order:3;flex:1 1 100%;width:100%;min-width:0;gap:3px}
.qi-set-switch.qi-has-names>span{display:flex;flex:1 1 0;min-width:0}
.qi-set-switch.qi-has-names>span:has(.km-bo-khoa){flex:0 0 33px}
.hud-khung .qi-set-switch.qi-has-names .km-bo-nut{display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;min-height:34px;width:100%;margin:0;padding:3px 5px;border-radius:3px;font-size:calc(12px * var(--co-chu,1));line-height:1.25}
.qi-set-index{flex:none;font-variant-numeric:tabular-nums;opacity:.8}
.qi-set-caption{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qi-set-switch .dang-chon .qi-set-caption{font-weight:700}
dialog.qi-popup.qi-set-dialog{width:min(372px,calc(100vw - 18px));max-height:88dvh;padding:15px}
.qi-set-form{display:grid;gap:12px;padding-top:6px;font-size:15px;line-height:1.35;text-align:left}
.qi-set-form *{box-sizing:border-box}
.qi-set-field{display:grid;grid-template-columns:54px minmax(0,1fr);gap:8px;align-items:center;min-width:0}
.qi-set-field small{display:block;color:#20624b;font-size:12px;font-weight:700}
.qi-set-field input{display:block;min-width:0;width:100%;padding:8px;min-height:42px;font:inherit;font-size:16px;color:#382e20;border:1px solid #988761;background:#fffcf1}
.qi-set-help{font-size:13px;color:#655437}
.qi-set-actions{display:flex;justify-content:flex-end;gap:8px;padding-top:9px;border-top:1px solid #ae9c7c80}
.qi-set-actions button{padding:7px 13px;min-height:42px;border:1px solid #958664;cursor:pointer;font:inherit;color:#493520;background:#fff6}
.qi-set-actions .qi-set-save{background:#812e25;color:#fffaeb;border-color:#68231f;font-weight:700}
.qi-set-form :focus-visible,.hud-khung .qi-set-rename:focus-visible{outline:2px solid #196753;outline-offset:2px}
.qi-combat-sets b,.qi-layout-note,.qi-prep-tech{overflow-wrap:anywhere}
@media(max-width:350px){.hud-khung .qi-set-switch.qi-has-names .km-bo-nut{padding-inline:3px;gap:4px}}

.ui-trade-header .qi-keep-one{display:block;flex:1 1 100%;box-sizing:border-box;min-width:0;max-width:100%;padding:0 2px;white-space:normal;line-height:1.25}
.qi-keep-one .ui-toggle{min-height:36px;cursor:pointer;touch-action:manipulation}
.qi-keep-one .ui-toggle:focus-within{outline:1px solid currentColor;outline-offset:1px}
.qi-keep-one small{display:block;font-size:.88em;color:var(--chu-phu,#655a48);margin:4px 0 3px;overflow-wrap:anywhere}
.qi-keep-one .chu-do{color:var(--chu-do,#782721)}


.qi-hist{flex:1 1 100%;box-sizing:border-box;min-width:0;max-width:100%;border-block:1px solid #98795566;color:var(--muc,#302e26);text-align:left;font-size:inherit;line-height:1.35}
.qi-hist summary{display:flex;align-items:center;gap:6px;min-height:36px;padding:1px 6px 1px 0;list-style:none;cursor:pointer;touch-action:manipulation}
.qi-hist summary::-webkit-details-marker{display:none}
.qi-hist summary::after{content:'';width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 2px 4px 6px}
.qi-hist[open] summary::after{transform:rotate(225deg);margin-top:6px}
.qi-hist summary strong,.qi-hist-head b{color:var(--chu-do,#782721)}
.qi-hist-state{margin-left:auto;color:#205b49;font-size:.94em}
.qi-hist-body{padding:0 1px 8px;overflow-wrap:anywhere}
.qi-hist .qi-hist-buttons,.qi-hist-head{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.qi-hist .qi-hist-buttons button{font:inherit;font-size:.96em;line-height:1.25;padding:5px 7px;min-height:34px;flex:1 0 auto;touch-action:manipulation;cursor:pointer}
.qi-hist button:disabled{opacity:.48;cursor:default}
.qi-hist .qi-hist-buttons button[aria-pressed=true],.qi-hist .qi-hist-buttons button.qi-hist-now{color:#fff8df;background:#81281f;border-color:#74231b}
.hud-man-hoi .qi-pill-confirm{white-space:pre-line}.hud-man-hoi .qi-pill-confirm::first-line{font-weight:bold;color:#802523}.qi-hist .qi-hist-year .qi-hist-head b{color:#195944}
.qi-hist .qi-hist-buttons button.qi-hist-delete{color:#802523;flex:0 0 auto}
.qi-hist .qi-hist-buttons button.qi-hist-restore{color:#164b3d;font-weight:bold}
.qi-hist p{margin:6px 0;font-size:.93em}
.qi-hist-note{color:#782721}
.qi-hist-note:empty{display:none}
.qi-hist-card{padding:8px 0 4px;margin:6px 0 0;border-top:1px solid #98795566}
.qi-hist-head{justify-content:space-between;font-size:.94em}
.qi-hist time,.qi-hist-realm{color:#625342;font-size:.93em}
.qi-hist-name{margin:2px 0}
.qi-hist-card .qi-hist-buttons{margin-top:6px}

.mod-ct .qi-overview{padding:0 0 0 1.1em;margin:3px 0 8px;line-height:1.35;list-style:disc outside;color:var(--muc,#302e26);white-space:normal}
.mod-ct .qi-overview li{display:list-item;margin:0;padding:0;overflow-wrap:anywhere}
.mod-ct .qi-overview li+li{border-top:1px solid #98795544}
.mod-ct .qi-overview strong,.mod-ct .qi-overview li::marker{color:var(--chu-do,#782721)}
.mod-ct .qi-overview details{padding:0;margin:0;min-width:0}
.mod-ct .qi-overview summary{display:block;position:relative;box-sizing:border-box;list-style:none;cursor:pointer;min-height:34px;padding:7px 19px 7px 2px;line-height:1.35;white-space:normal;touch-action:manipulation}
.mod-ct .qi-overview summary::-webkit-details-marker{display:none}
.mod-ct .qi-overview summary::after{content:'';position:absolute;top:calc(50% - 4px);right:6px;width:6px;height:6px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg);opacity:.72}
.mod-ct .qi-overview details[open] summary::after{transform:rotate(135deg)}
.mod-ct .qi-overview details>b{display:block;font-size:.94em;color:#205b49;padding:1px 2px 0}
.mod-ct .qi-overview details>p{margin:0;padding:2px 3px 9px;font-size:.94em;line-height:1.4;text-align:left}
.qi-stock-plan .qi-stock-status .qi-use-priority{font-size:.91em;line-height:1.12;color:#205b49;background:#2a6a5211;border:1px solid #376b57;min-height:34px;font-weight:600;padding:3px 7px}
.qi-stock-plan .qi-stock-status .qi-use-priority:active:not(:disabled){color:#fff;background:#205b49}
.qi-stock-plan .qi-stock-status .qi-stock-reset{min-height:34px}
.qi-stock-plan .qi-stock-status{flex-wrap:wrap;justify-content:flex-end}
.qi-stock-plan .qi-stock-status span{margin-right:auto;font-variant-numeric:tabular-nums}
.qi-stock-plan .qi-sorted-note{font-size:.86em;margin-bottom:5px}
.qi-stock-plan .qi-saved-order{margin:2px 0 6px;color:#205b49;font-size:.93em;font-weight:600}


.qi-local-craft{margin:0 0 7px;line-height:1.3;color:var(--muc,#433526);font-size:.96em}
.qi-local-craft .qi-brew-source button{min-height:34px}
.qi-local-craft .qi-source-title{font-size:.95em;font-weight:600;margin-bottom:3px;display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap}
.qi-local-craft .qi-source-title small{color:var(--muc-nhat,#65543c);font-size:.94em;font-weight:400}
.qi-local-craft summary{cursor:pointer;color:#245542;font-weight:600;padding:2px 0;overflow-wrap:anywhere}
.qi-local-craft details{font-size:.94em}
.qi-local-craft details[open]{padding-bottom:4px}
.qi-local-craft .qi-shortfall{color:var(--chu-do,#8d2f28)}
.qi-local-craft button.qi-reset{font:inherit;border:1px solid currentColor;background:#fff6;color:#8d2f28;margin-top:4px;padding:4px 6px}


.qi-apothecary .ui-modal-body{display:flex;flex-direction:column;min-height:0;gap:8px}
.qi-apothecary .ui-item-grid{flex:none;max-height:clamp(104px,27dvh,216px)}
.qi-layout-note{clear:both;box-sizing:border-box;max-width:100%;padding:4px 7px;margin:5px 0;border-inline-start:3px solid currentColor;background:#2d735511;color:#205b49;font-weight:600;font-size:.94em;line-height:1.33;white-space:normal;overflow-wrap:anywhere;text-align:left}
.qi-pill-realm{display:block;clear:both;box-sizing:border-box;max-width:100%;min-width:0;margin:5px 0 6px;padding:4px 7px;border-inline-start:3px solid currentColor;background:#2d735511;color:#205b49;font-size:.95em;line-height:1.33;white-space:normal;overflow-wrap:anywhere;text-align:left}
.qi-pill-realm[data-fit="future"]{color:#78521a;background:#a6781814}
.qi-pill-realm[data-fit="past"],.qi-pill-realm[data-fit="blocked"]{color:#872e26;background:#a1312010}
.qi-pill-realm .qi-pill-note{color:var(--muc,#403730);font-size:.94em;margin-top:1px}
/* Ghost Market. Leave the offer shelf and tray at their native sizes. */
.qi-gm-bar,.qi-gm-views,.qi-gm-tags{display:flex;align-items:center}
.qi-gm-bar{flex:none;justify-content:space-between;gap:4px;margin:1px 3px 2px;color:var(--muc-nhat);font-size:calc(12px * var(--co-chu,1));line-height:1.25}
.qi-gm-views{flex:none;border:1px solid var(--vien-muc)}
.qi-gm-views button,.qi-gm-info{font:inherit;color:var(--muc);background:transparent;border:0;cursor:pointer;touch-action:manipulation}
.qi-gm-views button{min-height:30px;min-width:43px;font-weight:bold;padding:3px 6px}
.qi-gm-views button[aria-pressed=true]{background:var(--chu-do,#812b24);color:#fff9e7}
.qi-gm-row{min-width:0;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}
.qi-gm-row .ui-item-tile{touch-action:pan-y pinch-zoom}
.qi-gm-row .ui-item-tile img{-webkit-user-drag:none}
.qi-gm-row .ui-item-tile-footer{line-height:1.2;min-height:14px;height:auto}
.qi-gm-row .ui-item-tile-footer svg{vertical-align:middle}
.qi-gm-row button.qi-gm-info{display:block;border:0;box-shadow:none;box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
.qi-gm-views button:focus-visible,.qi-gm-info:focus-visible,.qi-gm-row .ui-item-tile:focus-visible{outline:2px solid #17634e;outline-offset:1px}
:is(.ui-bm-pick,.ui-bm-col) .ui-item-grid.ui-bm-bag.qi-gm-grid{grid-template-columns:repeat(auto-fill,minmax(calc(60px * var(--co-chu,1)),1fr));gap:7px 5px;padding:4px}
.qi-gm-grid .qi-gm-row{display:flex;flex-direction:column;gap:1px}
.qi-gm-grid .qi-gm-row .qi-gm-info{width:100%;font-size:calc(11px * var(--co-chu,1));line-height:1.15;padding:2px 1px;border-bottom:1px solid #9679516b;color:#51432e;background:#957c471a;min-height:24px;border-radius:2px;flex:1}
.qi-gm-grid .qi-gm-info:active,.qi-gm-list .qi-gm-info:active{background:#37795c1d}
:is(.ui-bm-pick,.ui-bm-col) .ui-item-grid.ui-bm-bag.qi-gm-list{grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:0 10px}
.qi-gm-list .qi-gm-row{display:grid;grid-template-columns:54px minmax(0,1fr);gap:10px;align-items:center;border-bottom:1px solid #92794d59;padding:6px 2px}
.qi-gm-list .qi-gm-row .qi-gm-info{background:transparent;text-align:left;padding:2px 3px;align-self:stretch;white-space:normal}
.qi-gm-name{display:block;margin-bottom:4px;font-size:calc(14px * var(--co-chu,1));line-height:1.2}
.qi-gm-tags{gap:3px 4px;flex-wrap:wrap;line-height:1.25;font-size:calc(12px * var(--co-chu,1))}
.qi-gm-tags>span{background:#957c471c;color:var(--muc);padding:2px 5px;border-radius:3px}
.qi-gm-tags>span:first-child{background:#25614916;color:#185640}
.qi-gm-tags>.qi-gm-sale:first-child{background:#8c480e;color:#fff9e8}
.hud-khung.ui-modal.qi-gm-detail{background:var(--ui-paper,#f0e9d6)}
.qi-gm-detail .ui-modal-body{overflow-y:auto;gap:8px;overflow-wrap:anywhere}
.qi-gm-detail .ui-modal-body>*{flex:none}
.qi-gm-detail .ui-the-vat{display:flow-root;min-width:0}
.qi-gm-detail .qi-gm-status{padding-top:7px;border-top:1px solid var(--vien-muc);display:grid;gap:3px;font-size:calc(13px * var(--co-chu,1))}
.qi-gm-detail .ui-modal-footer button{min-height:38px;padding:5px 15px}

.qi-sale-btn{display:inline-flex;justify-content:center;align-items:center;gap:.36em;box-sizing:border-box;min-height:32px;border:1px solid #806f55;background:#fffcf46b;color:#554432;font:inherit;font-weight:600;line-height:1.2;padding:5px 8px;cursor:pointer;touch-action:manipulation}
.qi-sale-btn:disabled{opacity:.52;cursor:default}
.qi-sale-btn:focus-visible{outline:2px solid #14624d;outline-offset:2px}
.qi-sale-btn:not(:disabled):active{background:#bea36855}
.qi-sale-btn[aria-pressed=true],.qi-sell-marked:not(:disabled){color:#195c4a;border-color:#29705a;background:#35755812}
.qi-sale-symbol,.qi-sale-tag:before{content:'';width:15px;height:15px;flex:none;background:currentColor;display:inline-block;clip-path:polygon(evenodd,0 0,54% 0,100% 46%,46% 100%,0 54%,0 0,17% 17%,17% 34%,34% 34%,34% 17%,17% 17%)}
.qi-mark-card,.qi-mark-toolbar{display:flex;align-items:center;gap:6px 10px;min-width:0;flex-wrap:wrap;flex:0 0 100%;font-size:.94em}
.qi-mark-card{width:100%;padding-bottom:4px}
.qi-mark-toolbar{flex:0 0 auto;margin:3px 0 5px}
.qi-mark-toolbar>span{flex:1;min-width:74px;font-size:.91em;color:var(--muc-nhat,#63533c);line-height:1.26;overflow-wrap:anywhere}
.qi-marking .bnv-o:not(.trong){cursor:pointer}
.bnv-o[data-qi-sale],.bnv-tt-anh[data-qi-sale]{position:relative;outline:2px solid #97551d;outline-offset:-2px}
.qi-sale-tag{display:grid;place-items:center;position:absolute;z-index:4;right:0;top:0;width:17px;height:17px;border:1px solid #fff6d7;background:#8c480e;color:#fff6db;border-radius:3px;pointer-events:none;box-shadow:0 1px 2px #3b240740}
.qi-sale-tag:before{width:12px;height:12px}
.bnv-o:has(.ui-item-lock)>.qi-sale-tag{top:40%}
.ui-trade .qi-sell-marked{font-size:1em;margin:2px 0 3px auto;min-height:30px;padding:4px 8px}
.qi-sale-receipt{padding:3px 0;color:#126549;font-weight:bold}
.qi-sale-dialog .ui-modal-body{min-width:0;overflow-y:auto}
.qi-sale-dialog .qi-sale-intro,.qi-sale-dialog .qi-sale-warn{margin:3px 0 7px;line-height:1.35}
.qi-sale-dialog .qi-sale-warn{padding:5px 7px;background:#9a31200f;border-inline-start:3px solid;color:#802921;font-weight:bold}
.qi-sale-row{display:flex;align-items:center;gap:7px;justify-content:space-between;border-top:1px dotted #938771a0;padding:9px 0}
.qi-sale-name{flex:1;min-width:0;display:flex;align-items:center;gap:7px;overflow-wrap:anywhere;line-height:1.3}
.qi-sale-name img{flex:none;max-width:30px}
.qi-sale-name small,.qi-sale-estimate{display:block;color:var(--muc-nhat,#655640);font-size:.91em}
.qi-sale-name small{margin-top:2px;color:#23664e}
.qi-held .qi-sale-name small{color:#892f21}
.qi-sale-step{display:inline-flex;align-items:center;gap:3px;font-variant-numeric:tabular-nums}
.qi-sale-step .qi-sale-btn{min-width:33px;min-height:34px;padding:2px 5px}
.qi-sale-count{color:#214f40;background:#39775d0a}
.qi-sale-actions{display:flex;flex:1;justify-content:end;gap:8px}
.qi-sale-actions .qi-sale-btn{min-height:40px;padding-inline:12px}
.qi-sale-confirm:not(:disabled){background:#7d231d;color:#fff4de;border:3px double #f5eacb}
@media(max-width:360px){.qi-sale-step .qi-sale-btn{min-width:29px}.qi-sale-name img{display:none}.qi-sale-actions .qi-sale-btn{padding-inline:6px}}

.qi-apothecary .qi-pill-info{min-width:0;flex:none}
.qi-apothecary .qi-pill-help{color:var(--muc-nhat,#655742);padding:6px 0 2px;border-top:1px solid #96866466}
.qi-apothecary .qi-pill-preview{box-sizing:border-box;min-width:0;height:clamp(145px,32dvh,270px);overflow-y:auto;overscroll-behavior:contain;padding:9px 10px;border:1px solid #ac987e;border-left:3px solid var(--chu-do,#782721);background:#fffcf15c;line-height:1.36}
.qi-apothecary .qi-pill-preview .bnv-tt{padding:0;border:0;background:none}
.qi-apothecary .qi-pill-preview .bnv-tt-head{padding-right:0}
.qi-apothecary .qi-pill-preview:focus-visible{outline:2px solid #216351;outline-offset:-2px}
@media(max-height:520px){.qi-apothecary .ui-item-grid{max-height:108px}.qi-apothecary .qi-pill-preview{height:auto;overflow:visible}}
.hud-phu[data-qi-brew]{box-sizing:border-box;max-width:100%;position:relative;margin:4px 0;padding:3px 5px 3px 25px;line-height:1.28;text-align:left;font-weight:500;border-left:2px solid currentColor;white-space:normal;overflow-wrap:anywhere}
.hud-phu[data-qi-brew="wine"]{color:#7c352c;background:#9d3d2510}
.hud-phu[data-qi-brew="tea"]{color:#245e46;background:#39794b12}
.hud-phu[data-qi-brew]::before{content:"";position:absolute;left:4px;top:50%;transform:translateY(-50%);width:16px;height:16px;background:center/contain no-repeat}
.hud-phu[data-qi-brew="wine"]::before{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%237c352c' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.5'%3E%3Cpath d='M5.5 2h9l1 5a5.5 5.5 0 1 1-11 0zM10 13v5M6 18h8'/%3E%3Cpath fill='%237c352c' d='M5 7q2-1 5 0t5 0a5 5 0 0 1-10 0'/%3E%3C/g%3E%3C/svg%3E")}
.hud-phu[data-qi-brew="tea"]::before{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23245e46' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.6'%3E%3Cpath d='M2 8h12v2a6 6 0 0 1-12 0zM14 8h2a2.5 2.5 0 0 1 0 5h-2.5M2 18h13M6 5c-1-2 1-2 0-4M10 5c-1-2 1-2 0-4'/%3E%3C/g%3E%3C/svg%3E")}
.estate-body:has(>.qi-field-plan)>.estate-tend{order:-1;margin-bottom:0}
.qi-brew-source{display:grid;grid-template-columns:1fr 1.65fr 1fr;flex-shrink:0;margin:2px 0 5px}
.qi-brew-source button{font:inherit;line-height:1.2;color:var(--muc,#302e26);border:1px solid #978b75;background:#fff6;min-height:38px;padding:5px 2px;cursor:pointer}
.qi-brew-source button+button{margin-left:-1px}
.qi-brew-source button[aria-pressed="true"]{background:#8b241b0e;position:relative;color:#812721;font-weight:bold;border-color:#812721;box-shadow:inset 3px 0 #812721}
.qi-pen-origin{font-size:.94em;line-height:1.3;margin-top:3px;color:var(--ad-xanh,#216145);overflow-wrap:anywhere;white-space:normal}
.qi-pen-origin.qi-blocked{color:var(--chu-do,#8c3221)}
.qi-pen-origin small{display:block;color:var(--muc-nhat,#685c48);font-size:.96em}
.qi-pen-help,.qi-pen-empty{line-height:1.35;color:var(--muc-nhat,#685c48);overflow-wrap:anywhere}
.qi-pen-source{margin:2px 0}
.qi-brew-portion{font-size:.93em;line-height:1.32;color:var(--muc,#302e26);margin-top:4px;overflow-wrap:anywhere}
.qi-brew-portion span{font-weight:600;color:#28644e;margin-right:.4em}
.qi-plan{margin:5px 0 8px;border:1px solid #a8987588;background:#fbf6e950;padding:0 9px;line-height:1.3;color:var(--muc,#302e26)}
.qi-plan summary{font-weight:600;color:#782721;padding:9px 0;cursor:pointer}
.qi-plan p,.qi-plan small{font-weight:400;display:block;margin:3px 0 6px;color:var(--chu-phu,#685c48);font-size:.9em}
.qi-plan select,.qi-plan button{font:inherit;color:inherit;border:1px solid #998f79;background:#fff8;min-height:36px;cursor:pointer}
.qi-plan select{box-sizing:border-box;display:block;width:100%;min-width:0;max-width:100%;padding:4px;margin:4px 0 7px;text-overflow:ellipsis}
.qi-plan label{display:block;font-weight:600;margin:7px 0;min-width:0}
.qi-plan label select{font-weight:400}
.qi-field-plan,.qi-stock-plan{min-width:0;max-width:100%;box-sizing:border-box}
.qi-plan.qi-stock-plan{padding:0 6px;container-type:inline-size;container-name:stock}
.qi-stock-plan>summary{margin:0 2px}
.qi-stock-plan>p{margin:0 2px 7px}
.qi-stock-plan .qi-notice{color:#83291c}
.qi-stock-table{width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.19;font:inherit;font-variant-numeric:tabular-nums}
.qi-stock-table .qi-col-prio{width:76px}
.qi-stock-table .qi-col-now{width:50px}
.qi-stock-table .qi-col-goal{width:60px}
.qi-stock-table th,.qi-stock-table td{padding:6px 1px;text-align:center;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}
.qi-stock-table th:first-child,.qi-stock-table td:first-child{text-align:left}
.qi-stock-table thead th{background:#82734515;border-block:1px solid #98856572;font-weight:600;font-size:.91em;color:var(--muc,#55412b);padding:5px 0}
.qi-stock-table thead th:first-child{padding-left:5px}
.qi-stock-table tbody tr{border-bottom:1px solid #95805f66}
.qi-stock-table tr.qi-moved,.qi-stock-table tr.qi-shown{background:#507c5f18}
.qi-stock-table tr.qi-moved{scroll-margin-block:6px}
.qi-stock-table .qi-stock-label{display:flex;align-items:center;gap:6px;min-width:0}
.qi-stock-table .qi-stock-label>div{min-width:0}
.qi-stock-table button.qi-stock-name{display:block;font:inherit;font-size:.96em;text-align:left;padding:0;min-height:26px;line-height:1.16;background:none;border:0;white-space:normal;overflow-wrap:anywhere}
.qi-stock-table .qi-stock-label small{font-size:.84em;margin:1px 0 0;line-height:1.16}
.qi-stock-table .qi-stock-icon{flex:none;padding:0}
.qi-stock-table .qi-current{font-weight:600}
.qi-stock-table .qi-harvest-total{display:block;margin:2px 0 0;font-size:.83em;font-weight:500;line-height:1.1;color:inherit}
.qi-stock-table .qi-current[data-met=soon] .qi-harvest-total{color:#15583f}
.qi-stock-table .qi-current[data-met=yes]{color:#15583f}
.qi-stock-table .qi-current[data-met=no]{color:#873416}
.qi-stock-table .qi-rank{display:flex;gap:2px;justify-content:center}
.qi-stock-table .qi-rank button{display:grid;place-items:center;min-width:0;min-height:36px;width:35px;padding:0;background:rgba(255,251,231,.42);border:1px solid #ac9976ac;touch-action:manipulation}
.qi-stock-table .qi-rank button:disabled{opacity:.28}
.qi-stock-table .qi-rank button:active:not(:disabled){background:#205b49;color:white}
.qi-stock-table input{box-sizing:border-box;min-width:0;width:100%;font:inherit;color:inherit;text-align:center;height:36px;padding:1px 2px;border:1px solid #a79879;background:#fff9;appearance:textfield;-moz-appearance:textfield}
.qi-stock-table input::-webkit-inner-spin-button,.qi-stock-table input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.qi-stock-table .qi-planned input{font-weight:bold;color:#225b48;border-color:#49715e}
.qi-stock-table input:focus,.qi-stock-table button:focus-visible{outline:2px solid #83291c;outline-offset:-2px}
.qi-stock-counts{padding:6px 8px;background:#2c685416;border-left:3px solid #205b49;font-weight:400}
.qi-stock-counts button{margin-top:4px;padding:3px 6px;min-height:32px}
.qi-stock-table .qi-stock-expanded>td{padding:0 0 6px}
.qi-stock-plan>small{margin:6px 2px}
@container stock (max-width:313px){
.qi-stock-table .qi-col-prio{width:56px}
.qi-stock-table .qi-col-now{width:39px}
.qi-stock-table .qi-col-goal{width:49px}
.qi-stock-table .qi-rank{flex-direction:column;align-items:center;gap:1px}
.qi-stock-table .qi-rank button{width:41px;min-height:29px}
.qi-stock-table .qi-stock-label{gap:4px}
.qi-stock-table th,.qi-stock-table td{padding-block:4px}
.qi-stock-table thead th{font-size:.84em}
}

button.qi-stock-icon{display:inline-grid;place-items:center;box-sizing:border-box;vertical-align:middle;position:relative;min-width:38px;width:38px;height:38px;padding:0;line-height:1;touch-action:manipulation}
button.qi-stock-icon[aria-expanded=true]{border-color:#205b49;box-shadow:inset 0 0 0 1px #205b49;background:#2d73551a}
.qi-stock-icon .qi-stock-glyph{display:inline-grid;place-items:center;position:relative;width:36px;height:36px;pointer-events:none}
.qi-stock-icon .qi-stock-glyph .bnv-anh{margin:0;width:32px;height:32px}
.qi-stock-icon .qi-stock-glyph[data-qi-tag]::before{inset:0 auto auto 0}
.qi-stock-icon .qi-stock-glyph>.qi-brew-marks{bottom:0;left:0}
.qi-stock-icon .qi-stock-glyph>.qi-brew-marks .qi-brew-badge{width:13px;height:13px}
.qi-stock-info{display:block;min-width:0;max-width:100%;padding:6px 8px 8px;box-sizing:border-box;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.35;background:var(--giay,#f5efda);border-inline-start:3px solid #205b49}
.qi-stock-info .ui-the-vat{display:flow-root;white-space:normal}
.qi-stock-info-head,.qi-herb-use{display:flex;align-items:center;gap:6px}
.qi-stock-info-head{margin-bottom:5px;scroll-margin-block:45px}
.qi-stock-info-head>b,.qi-herb-use>div{flex:1;min-width:0}
.qi-stock-info button{font:inherit;cursor:pointer;min-width:34px;min-height:34px;padding:2px 7px;white-space:normal;color:#205b49;border:1px solid #a59880;background:#fffcf565;touch-action:manipulation}
.qi-stock-info button[aria-pressed=true]{background:#285d4f;color:white}
.qi-stock-info .qi-herb-group{clear:both;margin-top:7px}
.qi-stock-info .qi-herb-use{padding:5px 0;border-top:1px solid #a8987555}
.qi-stock-info .qi-herb-use small{display:block;margin:0;font-weight:400}
.qi-stock-info .qi-herb-secondary{text-align:left;width:100%}

.qi-plan button:disabled{opacity:.45}
.qi-stock-tools{display:grid;grid-template-columns:1.05fr 1fr 1fr;gap:4px;margin:0 0 6px}
.qi-stock-tools select{margin:0;min-height:36px;padding:4px 18px 4px 6px;appearance:none;font-size:.9em;line-height:1.22;background-color:#fff9e990;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-size:4px 4px;background-position:right 10px center,right 6px center;background-repeat:no-repeat}
.qi-stock-tools select[data-active=true]{border-color:var(--chu-do,#782721);color:var(--chu-do,#782721);background-color:#932c0c0b;font-weight:600}
.qi-stock-tools option{font-weight:400;color:var(--muc,#302e26);background:#f9f4e5}
.qi-stock-status{display:flex;align-items:center;gap:5px;justify-content:space-between;margin:-1px 0 5px 2px}
.qi-stock-status span{font-size:.88em;color:var(--chu-phu,#655a48)}
.qi-stock-status .qi-stock-reset{font-size:.9em;font-weight:600;color:var(--chu-do,#782721);padding:3px 8px;min-height:32px}
.qi-stock-status button:focus-visible,.qi-stock-tools select:focus-visible{outline:2px solid var(--chu-do,#782721);outline-offset:-2px}
.qi-stock-table.qi-browsing .qi-col-prio{width:47px}
.qi-stock-table .qi-stock-rank{font-size:.95em;font-weight:600;color:var(--chu-phu,#655a48)}
.qi-stock-table .qi-stock-label .qi-stock-name{min-height:0;line-height:1.18;padding:2px 0}
.qi-stock-table .qi-stock-label small{margin:0;line-height:1.2}
.qi-stock-table .qi-stock-label .qi-grade-text{font-weight:600}
.qi-stock-table .qi-stock-label .qi-stock-icon{border-color:var(--qi-grade,#998f79);box-shadow:0 0 0 .5px var(--qi-grade,#998f79)}
.qi-stock-table .qi-stock-label .qi-stock-icon[aria-expanded=true]{outline:2px solid var(--qi-grade,#205b49);outline-offset:1px}
.qi-stock-table .qi-grade-text,.qi-stock-table .qi-stock-label .qi-stock-name{color:var(--qi-grade,inherit);color:color-mix(in srgb,var(--qi-grade,var(--muc,#302e26)) 76%,#17150e)}
.qi-stock-table [data-qi-grade="1"] .qi-grade-text,.qi-stock-table [data-qi-grade="0"] .qi-grade-text{color:var(--chu-phu,#655a48)}
.qi-stock-table .qi-no-results td{text-align:center;padding:15px 5px;font-size:.95em}
@container stock (max-width:313px){
.qi-stock-tools{gap:3px}
.qi-stock-tools select{font-size:.84em;padding-inline:3px 14px;background-position:right 7px center,right 3px center}
.qi-stock-table.qi-browsing .qi-col-prio{width:39px}
}

.qi-plan .qi-clear{margin:5px 0;padding:0 8px;color:#782721}

.estate-foot .qi-ready{min-width:0;line-height:1.25;overflow-wrap:anywhere}
.estate-foot>.qi-ready+*,.estate-foot>.qi-ready+* button{flex-shrink:0;white-space:nowrap}
@media(max-width:360px){.estate-foot:has(>.qi-ready){gap:5px}.estate-foot>.qi-ready+* button{padding-inline:6px}}
.estate-foot .qi-ready small{display:block;font-weight:600;color:var(--muc,#403b32);margin-top:2px}
.qi-tend-note{font-size:0.9em;line-height:1.3;color:var(--chu-phu,#685c48);margin-top:3px}
.fd-ds .qi-stipend{display:block;padding:7px 0;margin:5px 0;border-block:1px solid #9177514d}
.fd-ds .qi-stipend dt{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.fd-ds .qi-stipend dd{margin:0;text-align:left;font-weight:normal;white-space:normal;overflow-wrap:anywhere}
.qi-stipend .estate-tend{margin:0}
.qi-stipend .ui-toggle{font-weight:600}
.qi-reload{background:#812721;color:#fff6e5;border:1px solid #531912;padding:.4em .7em;margin-top:6px;font:inherit;cursor:pointer}
.qi-reload:focus-visible{outline:2px solid currentColor;outline-offset:-4px}

.mod-panel:has(.qi-targets){width:min(418px,calc(100vw - 28px));max-width:100%;max-height:min(86dvh,790px);box-sizing:border-box;padding:11px 12px}
.mod-panel:has(.qi-targets) .mod-panel-dau{font-size:15px;color:var(--chu-do,#812620)}
.mod-panel:has(.qi-targets) .mod-panel-dau .hud-phu{display:none}
dialog.qi-popup{padding:12px;box-sizing:border-box;border:1px solid #796c4c;outline:1px solid #b9b196;outline-offset:-5px;background:#f1ecd9;color:var(--muc,#302e26);width:min(445px,calc(100vw - 20px));max-height:90dvh;overflow:auto;font-family:inherit;pointer-events:auto;box-shadow:0 8px 40px #18100952}
.hud-tran button.qi-combat-sets{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:40px;margin:0;padding:5px 11px;white-space:normal;line-height:1.22;color:var(--muc,#382e20);border:1px solid var(--vien-hud,#978765);background:rgba(123,111,66,.065);font-size:calc(14px * var(--co-chu,1))}
.hud-tran button.qi-combat-sets span{color:var(--chu-do,#862e25);font-weight:600}
.qi-battle-list{display:grid;gap:8px;font-size:14px;text-align:left;line-height:1.35;overflow-wrap:anywhere}
.qi-battle-hint{color:#62553d}
.qi-battle-row{display:flex;align-items:center;justify-content:space-between;gap:6px;border:1px solid #b6ac91;background:#fffcf355;padding:9px}
.qi-battle-active{border-color:#648573;background:#dce5d580}
.qi-battle-active b{color:#265643}
.qi-battle-stats{margin:2px 0}
.qi-battle-skills{font-size:13px;color:#665437}
.qi-battle-warn{color:#8c3221}
.qi-battle-list button{min-height:42px;flex:none;cursor:pointer;font:inherit;font-weight:600;line-height:1.25;padding:6px 10px;border:1px solid #86795b;background:#fff7;color:inherit}
.qi-battle-list button.qi-combat-pick{background:#7e2c24;color:#fffae9;border-color:#68231f}
.qi-battle-list button:disabled{opacity:.6}
.qi-battle-list button:focus-visible{outline:2px solid #196753;outline-offset:2px}
@media(max-width:365px){.qi-battle-row{flex-direction:column;align-items:stretch}}
.qi-battle-win{color:#28503e}
.qi-battle-first{font-size:13px;color:#514737}
.qi-battle-skills summary{cursor:pointer;min-height:24px;padding-top:3px}

dialog.qi-popup::backdrop{background:#20181070}
.qi-popup-head{display:flex;align-items:center;justify-content:space-between;padding:0 0 6px;color:#822520;font-size:17px}
.qi-popup-head .qi-close{position:relative;color:#782721;padding:0;min-width:38px;min-height:36px;background:#fff5;border:1px solid #908771;cursor:pointer}
.qi-popup-head .qi-close::before,.qi-popup-head .qi-close::after{content:"";position:absolute;top:50%;left:50%;height:1.6px;width:16px;background:currentColor;transform:translate(-50%,-50%) rotate(45deg)}
.qi-popup-head .qi-close::after{transform:translate(-50%,-50%) rotate(-45deg)}
.qi-targets{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;color:var(--muc,#302e26);font-size:14px;line-height:1.3;text-align:left;min-width:0}
.qi-targets *{box-sizing:border-box}
.qi-targets :is(button,input,select){font:inherit;color:inherit;min-width:0;line-height:1.22}
.qi-targets :is(button,select){cursor:pointer}
.qi-targets :disabled{opacity:.56;cursor:default}
.qi-targets button:focus-visible,.qi-targets summary:focus-visible{outline:2px solid #196753;outline-offset:-3px}
.qi-targets .qi-btn,.qi-targets .qi-input{border:1px solid #998f79;background:#fff8;min-height:34px;padding:5px 7px;white-space:normal}
.qi-targets .qi-input{display:block;max-width:100%}
.qi-modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.qi-logistics-inline,.qi-freight-panel{width:100%;min-width:0;max-width:100%}
.qi-targets .qi-freight .qi-freight-tabs{grid-template-columns:1fr 1fr 1.16fr}
.qi-targets .qi-freight .qi-input{width:100%;text-overflow:ellipsis;min-height:38px}
.qi-targets .qi-freight .qi-btn{font-size:14px;min-height:38px}
.qi-targets .qi-freight :is(select,.qi-freight-tabs button){white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-inline:4px}
.qi-freight summary{cursor:pointer;color:#702820;min-height:36px;padding:8px 0}
.qi-freight .qi-freight-add{border-block:1px solid #998f7966}
.qi-freight .qi-freight-add[open]{padding-bottom:8px}
.qi-freight .qi-freight-actions{display:flex;align-items:center;justify-content:space-between;gap:3px;flex-wrap:wrap}
.qi-targets .qi-freight .qi-check{gap:4px;font-size:13px}
.qi-freight .qi-freight-actions .qi-btn{min-height:34px;padding:4px 7px}
.qi-freight .qi-freight-quantity{display:grid;grid-template-columns:1fr 1fr;align-items:end;gap:8px}
.qi-freight .qi-freight-enable{display:grid;gap:6px}
.qi-freight .qi-ledger{
  width:100%;max-width:100%;margin:4px 0;border-collapse:collapse;table-layout:auto;
  color:var(--muc,#302e26);font-family:inherit;font-size:calc(14px * var(--co-chu,1));
  line-height:1.3;font-variant-numeric:lining-nums tabular-nums;
}
.qi-freight .qi-ledger :is(th,td){text-align:left;padding:10px 9px;vertical-align:baseline;white-space:normal;line-height:1.32}
.qi-freight .qi-ledger :is(th:last-child,td){text-align:right}
.qi-freight .qi-ledger td{white-space:nowrap}
.qi-freight .qi-ledger thead th{padding:7px 9px;border-block:1px solid #99805a82;background:#82662c13;font-size:.9em;color:#67583d;font-weight:600}
.qi-freight .qi-ledger tbody tr{font-weight:650}
.qi-freight .qi-ledger tbody th{font-weight:inherit}
.qi-freight .qi-ledger tbody td{font-size:1.08em}
.qi-freight .qi-ledger .qi-line-limit{border-bottom:1px solid #99805a55}
.qi-freight .qi-ledger small{display:block;margin:2px 0 0;font-size:.88em;color:#665940;font-weight:400}
.qi-freight .qi-ledger .qi-line-used :is(th,td){padding-bottom:4px}
.qi-freight .qi-ledger .qi-line-used td{color:#7d3023}
.qi-freight .qi-ledger :is(.qi-line-reserved,.qi-line-owed) :is(th,td){padding-block:4px;font-size:.94em;font-weight:400;color:#574d38}
.qi-freight .qi-ledger :is(.qi-line-reserved,.qi-line-owed) th{padding-left:23px}
.qi-freight .qi-ledger .qi-line-owed :is(th,td){padding-bottom:11px}
.qi-freight .qi-ledger .qi-line-available{border-top:1px solid #766950;border-bottom:3px double #879380;background:#296c4e0d;color:#175744;font-size:1.06em}
.qi-freight .qi-credit-pay{display:grid;gap:6px;margin-top:5px;text-align:center}
@media(max-width:355px){.qi-freight .qi-ledger :is(th,td){padding-inline:6px}.qi-freight .qi-ledger :is(.qi-line-reserved,.qi-line-owed) th{padding-left:15px}}
.qi-freight .qi-freight-log{list-style:none;margin:0;padding:0}
.qi-freight .qi-freight-log li{padding:7px 2px;border-bottom:1px solid #998f796b}
.qi-freight .qi-plan.qi-freight-stock{margin:0;padding:0;background:none;border:0}
.qi-freight-stock .qi-stock-table .qi-stock-name{white-space:normal;height:auto}
.qi-freight-stock .qi-stock-label small{display:block;font-size:12px}
.qi-freight-stock .qi-stock-tools select{margin-block:2px;font-size:13px;min-height:34px;padding-right:17px}
.qi-freight-stock .qi-rank button{font:600 18px/1 system-ui,sans-serif}
.qi-freight-stock .qi-stock-table .qi-stock-icon{min-width:32px;width:32px;height:34px;background:transparent;border:0}
.qi-freight-stock .qi-freight-icon{height:30px;width:30px;object-fit:contain}
.qi-freight .qi-short:empty{display:none}
.qi-freight-stock>.qi-meta{margin-top:7px}
@container stock (max-width:300px){.qi-freight-stock .qi-stock-label .qi-stock-icon{display:none}}
@media(max-width:355px){.qi-targets .qi-freight .qi-freight-tabs button,.qi-targets .qi-modes .qi-btn,.qi-targets .qi-freight .qi-freight-actions .qi-btn,.qi-targets .qi-freight .qi-check{font-size:12px;padding-inline:2px}.qi-freight .qi-freight-actions{gap:2px}}
.ui-trade-custom:has(>.qi-logistics-inline){background:color-mix(in srgb,var(--giay,#f0e9d6) 88%,transparent)}
.qi-targets .qi-freight button.ui-select.qi-freight-pick{
  display:flex;align-items:center;justify-content:space-between;width:100%;max-width:100%;min-width:0;
  gap:5px;min-height:35px;margin:0;padding:0 8px;line-height:1.28;
  color:var(--muc,#2b2b2b);background:rgba(250,246,234,.92);border:1px solid rgba(43,43,43,.25);
  border-radius:0;text-align:left;font-family:inherit;font-size:calc(12.5px * var(--co-chu,1));font-weight:400;color-scheme:only light
}
.qi-freight .qi-freight-pick .ui-select-label{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.qi-freight .qi-freight-pick .ui-select-arrow{display:inline-flex;align-items:center;font-size:1em;color:var(--chu-do,#851716);opacity:1;flex:none}
.qi-targets .qi-freight .qi-freight-pick[aria-expanded=true],.qi-targets .qi-freight .qi-freight-pick[data-active=true]{border-color:var(--chu-do,#851716)}
.qi-freight .qi-freight-pick[aria-expanded=true] svg{transform:rotate(180deg)}
.qi-freight .qi-stock-tools button.ui-select.qi-freight-pick{padding-inline:5px;gap:2px;min-height:32px}
.ui-popup.qi-freight-popup{
  box-sizing:border-box;margin:0;position:fixed;inset:auto;overflow-y:auto;overflow-x:hidden;
  padding:4px;overscroll-behavior:contain;touch-action:pan-y;color-scheme:only light;
  color:var(--muc,#2b2b2b);background-color:#f0e9d6;
  font-family:inherit;font-size:calc(12px * var(--co-chu,1));font-weight:400;line-height:1.35;
  border-radius:0;border:1px solid #887b61;box-shadow:0 4px 14px #38291840
}
.qi-freight-popup .ui-option-list{outline:none;text-align:left}
.qi-freight-popup .ui-option-list .ui-option{display:flex;align-items:center;min-height:32px;padding-block:5px;line-height:1.35;white-space:normal}
.qi-freight-popup .ui-option.active{background-color:#ae5e381c}
.qi-freight-popup .ui-option.selected{color:#801d16}
.qi-freight-popup::backdrop{background:transparent}
.qi-freight .qi-stock-table .qi-rank button svg{width:16px;height:16px}
.qi-freight-stock .qi-stock-table .qi-stock-name{font-size:calc(13px * var(--co-chu,1))}
.qi-freight-stock .qi-stock-table .qi-stock-label small{font-size:calc(11.5px * var(--co-chu,1))}

.qi-modes .qi-btn[aria-pressed=true]{background:#852523;color:#fff9e6;border-color:#631816;font-weight:bold}
.qi-targets .qi-find{width:100%;font-size:16px}
.qi-filters,.qi-ghead,.qi-meta-line,.qi-stat,.qi-tot{display:flex;align-items:center;justify-content:space-between;gap:6px}
.qi-filters{flex-wrap:wrap}
.qi-filters label,.qi-targets .qi-check{display:flex;align-items:center;gap:6px;cursor:pointer;min-height:32px}
.qi-targets input[type=checkbox]{flex-shrink:0;width:17px;height:17px;accent-color:#166553;margin:0}
.qi-note,.qi-meta,.qi-targets .qi-filters{font-size:13px;line-height:1.32;color:#655946}
.qi-results{max-height:min(56dvh,550px);min-height:60px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;display:flex;flex-direction:column;gap:8px;padding:0 1px 2px}
.qi-results>*{flex:none;min-width:0}
.qi-results .qi-group,.qi-targets .qi-recipe{display:block;text-align:left;width:100%;padding:7px 9px;border:1px solid #ac9e83;background:#fffcf268;overflow-wrap:anywhere}
.qi-group .qi-headtext,.qi-recipe .qi-output{font-weight:650;color:#702820;font-size:15px;line-height:1.18;overflow-wrap:anywhere}
.qi-group.qi-pet .qi-headtext{color:#195b4f}
.qi-targets .qi-link{display:block;background:transparent;border:0;border-bottom:1px dotted;padding:4px 1px;color:#185846;font-size:13px;white-space:nowrap}
.qi-targets .qi-x{min-width:45px;flex:none}
.qi-recipe[aria-pressed=true]{background:#e6efdc;border-color:#35735d;box-shadow:inset 3px 0 #32735d}
.qi-recipe .qi-parts{display:block;font-size:13px;line-height:1.32;margin-top:4px}
.qi-recipe .qi-action{flex:none;color:#165945;font-size:13px;font-weight:700}
.qi-targets .qi-empty{margin:6px 0}
.qi-targets .qi-group .qi-meta{display:block;margin-top:3px}
.qi-targets .qi-ok{color:#12604d}
.qi-targets .qi-short{color:#922e25}
.qi-targets .qi-stat{font-size:13px;line-height:1.26;padding:1px 0}
.qi-targets .qi-amount{font-variant-numeric:tabular-nums;font-weight:bold;white-space:nowrap;text-align:right}
.qi-targets .qi-unit{padding:6px 0;border-top:1px solid #ab9e8066}
.qi-targets .qi-unit:first-of-type{margin-top:6px}
.qi-targets .qi-unit:last-child{padding-bottom:0}
.qi-targets .qi-route{color:#165945;background:#fff7;border:1px solid #998f79;font-size:13px;min-height:34px;display:block;width:100%;margin:6px 0;text-overflow:ellipsis}
.qi-targets .qi-editor{display:grid;grid-template-columns:minmax(0,1fr) 34px 48px 34px;align-items:center;gap:4px;margin:7px 0}
.qi-targets .qi-editor input{width:100%;padding:2px;text-align:center}
.qi-targets .qi-remove{color:#8c2720}
.qi-targets .qi-tot{padding:5px 0;border-bottom:1px solid #ab9e8066}
.qi-targets .qi-shopping{border-top:1px solid #ab9e80;border-bottom:1px solid #ab9e80;background:#fff3;padding:0 7px}
.qi-targets .qi-shopping>summary{font-weight:600;color:#822922;cursor:pointer;padding:9px 0}
.qi-targets .qi-shopping[open]{padding-bottom:6px}
.qi-targets .qi-subhead{font-weight:600;color:#74231e;letter-spacing:.02em;margin:2px 0 0}
.qi-targets .qi-batch-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}
.qi-targets .qi-mini{font-size:12px;font-weight:500}
.qi-targets .qi-qty{font-variant-numeric:tabular-nums;font-weight:600;margin-left:auto}
.qi-targets .qi-pick-info{color:#5b5345;font-size:12px;margin-top:1px}
@media(max-width:360px){.qi-targets{font-size:13px}.qi-filters .qi-input{max-width:100%}.qi-modes .qi-btn{padding-inline:3px}.qi-targets .qi-group{padding:6px}}
@media(max-height:490px){.qi-targets .qi-results{max-height:48dvh}}
.qi-delivery .qio-field{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}
.qi-targets .qi-delivery .qio-destination{width:100%;text-overflow:ellipsis}
.luyen-che .qi-tracking-bar,.luyen-che .qi-ingredient-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;line-height:1.18}
.luyen-che .qi-tracking-bar small{font-size:.9em;color:var(--muc-nhat,#655742)}
.luyen-che .qi-ingredient-actions{margin-bottom:8px;border-bottom:1px solid #a7977055;padding-bottom:7px}
.luyen-che button.qi-watch{font:inherit;line-height:1.15;cursor:pointer;min-height:34px;padding:4px 10px;color:#73201c;background:#fffcf1a6;border:1px solid #a88b72}
.luyen-che .qi-watch[aria-pressed=true]{color:#18573e;background:#ecf2dc;border-color:#49775c;box-shadow:inset 3px 0 #49775c}
.luyen-che button.qi-tracker-open,.luyen-che button.qi-ingredient-close{margin-left:auto;color:var(--muc,#302e26);border-color:#998f79}
.luyen-che button.qi-ingredient-close{font-size:1.2em;min-width:34px;padding:3px}
.luyen-che button.qi-track-pick{min-height:30px;padding:3px 8px}
.luyen-che .lc-chu.qi-ingredient{cursor:pointer;min-height:24px;align-content:center;max-width:100%}
.luyen-che .lc-chu.qi-selected{background:#fff4ce;outline:1px solid #b6906f}
.luyen-che .lc-lieu .qi-ingredient-card{box-sizing:border-box;flex:1 0 100%;min-width:0;max-width:100%;padding:8px;margin:4px 0;background:var(--giay,#f5efda);border:1px solid #ac987e;border-left:3px solid var(--chu-do,#782721);line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.luyen-che .qi-ingredient-card .ui-the-vat{display:flow-root}
.luyen-che .qi-ingredient:focus-visible,.luyen-che .qi-watch:focus-visible{outline:2px solid #7b2922;outline-offset:1px}
.ui-trade-detail-controls>.ui-trade-detail-actions:has(.qi-stock-delivery){flex-basis:100%}
.qi-targets .qi-delivery,.qi-targets .qi-delivery .qio-group{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;overflow-wrap:anywhere}
.qi-delivery .qio-line{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;min-width:0}
.qi-targets .qi-delivery .qio-primary{color:#fff9e6;background:#852523;border-color:#651b17;min-height:38px;font-weight:600}
.qi-targets .qi-delivery .qio-primary:hover:not(:disabled){background:#681f1c;color:#fffcf2}
.qi-targets .qi-delivery .qio-group .qi-meta{margin:0}
.qi-targets .qi-delivery .qio-status{font-size:13px;line-height:1.34;background:#fff8;border-left:3px solid;padding:6px 8px}
.qi-delivery .qio-disable{font-size:13px}
.qi-delivery .qio-status:empty{display:none}
/* A persistent notice in the player's status card, outside the scrolling
   event list. Keep it visible when the rest of the card is collapsed. */
.qi-mail-success{--qi-ink:#155e4e;--qi-paper:#e5eee1}
.qi-mail-refund{--qi-ink:#852523;--qi-paper:#f8e8db}
.qi-mail-hold{--qi-ink:#77440e;--qi-paper:#f7ebce}
.hud-trang-thai>.qi-mail,.hud-trang-thai.thu-gon>.qi-mail{
  display:flex!important;align-items:stretch;grid-column:1/-1;position:relative;min-width:0;
  color:#302e26;background:var(--qi-paper);border:1px solid var(--qi-ink);
  border-inline-start-width:4px;margin-top:4px;text-align:left;pointer-events:auto;
  font-size:calc(14px * var(--co-chu,1));line-height:1.26;isolation:isolate;
}
.hud-trang-thai>.qi-mail button{
  display:block;font:inherit;white-space:normal;cursor:pointer;min-height:44px;
  margin:0;padding:0;box-shadow:none;outline-offset:-3px;border:0;background:none;
}
.hud-trang-thai>.qi-mail .qi-mail-open{flex:1;min-width:0;text-align:left;color:#2e2b22;padding:6px 8px}
.qi-mail-label{display:flex;gap:4px;justify-content:space-between;align-items:baseline;flex-wrap:wrap;color:var(--qi-ink)}
.qi-mail-link{font-size:.92em;white-space:nowrap;text-decoration:underline;text-underline-offset:2px}
.qi-mail-text{display:block;overflow-wrap:anywhere;margin-top:2px}
.qi-mail-text>span{display:block;font-size:.92em;color:#52493a;margin-top:1px}
.hud-trang-thai>.qi-mail .qi-mail-close{flex:0 0 42px;border-inline-start:1px solid #907b5850;font-size:24px;color:var(--qi-ink)}
.hud-trang-thai>.qi-mail button:focus-visible{outline:2px solid var(--qi-ink)}
.hud-trang-thai>.qi-mail button:active{background:#6f4c3012}
.qi-delivery .qi-history-title{margin-top:5px}
.qi-delivery .qi-group.qi-history{border-inline-start:3px solid var(--qi-ink);background:var(--qi-paper);gap:3px}
.qi-history strong{color:var(--qi-ink)}
.ten-vat[data-qi-tag]::before,.qi-drop[data-qi-tag]::before{margin-inline-end:3px;vertical-align:.08em}
.qi-bond{display:block;line-height:1.3;font-size:.95em;color:#5a503d;white-space:normal;overflow-wrap:anywhere}
.qi-bond.qi-unknown{font-style:italic}
.qi-bond.qi-cold{color:#8d4b0b;font-weight:600}
.qi-bond.qi-hostile{color:#95241c;font-weight:700}
.qi-bond.qi-warm{color:#146353;font-weight:600}

.hud-trang-thai .hud-danh[data-qi-funds]{grid-template-columns:minmax(0,1fr) auto;column-gap:6px}
.hud-trang-thai .hud-danh[data-qi-funds]>.ten:first-child{padding-right:0}
.hud-danh[data-qi-funds]>:not(:first-child):not(.qi-stones){grid-column:1/-1}
.hud-danh[data-qi-funds]>.qi-stones{
  grid-area:1/2;align-self:center;justify-self:end;padding-right:35px;
  line-height:1.3;font-size:calc(13px * var(--co-chu,1));font-variant-numeric:tabular-nums;
}
.qi-stones b:only-child::after,.qi-stones[data-no-icon] b::after{content:' LT'}
.hud-trang-thai>[data-qi-balance="only"],.hud-trang-thai>[data-qi-balance]>.linh-thach{display:none}
.hud-trang-thai>[data-qi-balance="injury"]{font-size:0}
.hud-trang-thai>[data-qi-balance="injury"]>:not(.linh-thach){font-size:calc(12px * var(--co-chu,1))}
@container (max-width:300px){
  .hud-trang-thai .hud-danh[data-qi-funds]>.ten:first-child{font-size:calc(14px * var(--co-chu,1))}
  .hud-danh[data-qi-funds]>.qi-stones{font-size:calc(12px * var(--co-chu,1));padding-right:32px}
}
@container (min-width:480px){
  .hud-trang-thai .hud-danh[data-qi-funds]{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;column-gap:12px}
  .hud-danh[data-qi-funds]>:not(:first-child):not(.qi-stones){grid-column:auto}
  .hud-danh[data-qi-funds]>.qi-stones{grid-column:3}
}
@media(orientation:landscape) and (max-height:520px) and (min-width:701px){
  .hud-danh[data-qi-funds]>.qi-stones{padding-right:6px}
}
.hud-trang-thai>.hud-thanh:has(>.hud-phu.chu-do:last-child){
  grid-template-columns:calc(62px * var(--co-chu,1)) minmax(20px,1fr) fit-content(55%);
}
.hud-trang-thai>.hud-thanh>.hud-phu.chu-do:last-child{
  white-space:normal;overflow-wrap:anywhere;min-width:0;line-height:1.2;justify-self:end;
}
.hud-trang-thai .qi-trials{cursor:pointer}
.qi-trials>:first-child{justify-self:start;border-bottom:1px dotted currentColor}
.qi-trials .hud-phu{color:#285d4f;font-variant-numeric:tabular-nums;font-size:.95em}
.qi-trials[data-empty] .hud-phu{color:var(--chu-do,#922721)}
.qi-trials[aria-expanded="true"]::after{
  grid-column:1/-1;content:attr(data-hint);padding:4px 7px;line-height:1.4;
  background:#99825a12;border-inline-start:2px solid #988355;
}
.mod-khoi-noi .qi-score{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap;line-height:1.3;pointer-events:none}
.mod-khoi-noi .qi-score svg{display:block;width:85px;height:17px;flex:none}
.mod-khoi-noi .qi-score strong{font-size:13px;color:#285d4f;white-space:nowrap}
.mod-khoi-noi .qi-score[data-stars="0"] strong,.mod-khoi-noi .qi-score[data-stars="1"] strong,.mod-khoi-noi .qi-score[data-stars="2"] strong,.mod-khoi-noi .qi-warn{color:var(--chu-do,#922721)}
.mod-khoi-noi .qi-cave-row{display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px;font-size:13px;line-height:1.4}
.mod-khoi-noi .qi-cave-row button{padding:3px 4px;min-height:28px;background:transparent;border:0;box-shadow:none;font:inherit;color:#285d4f;text-decoration:underline;text-underline-offset:3px}
.mod-khoi-noi .qi-cave-help{line-height:1.45;padding:3px 7px;border-inline-start:2px solid #988355;white-space:pre-line}
.mod-khoi-noi .qi-herbs{color:#285d4f;font-size:13px;line-height:1.4}
.hud-the .qi-last{display:block;color:#246052;white-space:normal;font-weight:600}
.ui-bulk-sell-name .bnv-pham[data-qi-tag]{white-space:normal;line-height:1.25;overflow-wrap:anywhere}
.bnv-tui [data-qi-copies]>.bnv-sl:not(.qi-copy-total){display:none}
.bnv-tui .qi-copy-total{z-index:3;pointer-events:none}
/* The game also uses ::after for the Clear Pouch selection check. */
.bnv-tui .bnv-o[data-tui].deo-bo-khac:not(.danh-dau)::after{content:none}
.bnv-tui .bnv-o[data-tui].deo-bo-khac.danh-dau::after{width:auto;height:auto;border-radius:0;box-shadow:none}
[data-qi-owned].bnv-tt-anh{position:relative}
.qi-owned{
  position:absolute;top:1px;left:50%;transform:translateX(-50%);z-index:3;
  width:14px;height:14px;box-sizing:border-box;border:1px solid #fff8de;
  border-radius:50%;background:#126548;box-shadow:0 1px 2px #33231355;
  pointer-events:none;user-select:none;
}
.bnv-tt-anh>.qi-owned{width:18px;height:18px}
.qi-owned::before{content:'';position:absolute;left:32%;top:10%;width:24%;height:54%;
  border:solid white;border-width:0 2px 2px 0;transform:rotate(45deg)}
[data-qi-vessels].bnv-tt-anh{position:relative}
.qi-brew-marks{
  position:absolute;bottom:1px;left:1px;z-index:3;pointer-events:none;
  display:flex;gap:1px;line-height:0;user-select:none;
}
.qi-brew-badge{
  display:block;width:14px;height:14px;border-radius:3px;box-shadow:0 0 0 1px #fff6daaa;
  background-position:center;background-repeat:no-repeat;background-size:93%;
}
.qi-brew-wine{background-color:#7c352c;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23fff9e7' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.9'%3E%3Cpath d='M5.5 2h9l1 5a5.5 5.5 0 1 1-11 0zM10 13v5M6 18h8'/%3E%3Cpath fill='%23fff9e7' d='M5 7q2-1 5 0t5 0a5 5 0 0 1-10 0'/%3E%3C/g%3E%3C/svg%3E")}
.qi-brew-tea{background-color:#245e46;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23fff9e7' stroke-linejoin='round' stroke-linecap='round' stroke-width='2'%3E%3Cpath d='M2 8h12v2a6 6 0 0 1-12 0zM14 8h2a2.5 2.5 0 0 1 0 5h-2.5M2 18h13M6 5c-1-2 1-2 0-4M10 5c-1-2 1-2 0-4'/%3E%3C/g%3E%3C/svg%3E")}
/* Stack beside the quantity on narrow pouch and shop tiles. */
.bnv-o[data-qi-vessels]{container-type:inline-size}
@container (max-width:54px){
  .bnv-o>.qi-brew-marks{flex-direction:column}
  .bnv-o>.qi-brew-marks>.qi-brew-badge{width:clamp(9px,50cqw - 10px,14px);height:clamp(9px,50cqw - 10px,14px)}
  .bnv-o:has(.ui-item-lock)[data-qi-vessels][data-qi-tag]>.qi-brew-marks{left:auto;right:1px;top:1px;bottom:auto;flex-direction:row}
}
@container (max-width:42px){
  .bnv-o:has(.ui-item-lock)[data-qi-vessels][data-qi-tag]>.qi-brew-marks{flex-direction:column}
}
.qi-vessel-icon>.qi-brew-marks>.qi-brew-badge{width:11px;height:11px}
.ui-card-media>.qi-vessel-icon>.qi-brew-marks>.qi-brew-badge{width:14px;height:14px}
.qi-small:not([data-qi-tag]):not([data-qi-vessels]){display:contents}
.qi-small{display:inline-flex;position:relative;vertical-align:middle;flex:none}
[data-qi-tag]::before{
 content:attr(data-qi-tag);pointer-events:none;display:inline-block;box-sizing:border-box;width:max-content;height:auto;max-width:none;max-height:none;overflow:visible;
 font-size:10px;font-weight:bold;line-height:1.15;color:#fffef5;background:#146353;text-shadow:none;
 border-radius:3px;padding:1px 3px;z-index:3;box-shadow:0 0 0 1px #fff6da99;white-space:nowrap;
}
.bnv-tt-anh[data-qi-tag]{position:relative}
.bnv-tt-anh[data-qi-tag]::before,.bnv-o[data-qi-tag]::before,.qi-small[data-qi-tag]::before{position:absolute;inset:1px auto auto 1px}
.bnv-pham[data-qi-tag]::before{position:static;vertical-align:.1em;margin-inline-end:4px}
.ui-item-mini[data-qi-tag]::before,.qi-small[data-qi-tag]::before{font-size:8px;padding:1px 2px;inset:-2px auto auto -1px}
[data-qi-tag="Tiến"]::before{background:#863519}
[data-qi-tag="Trợ"]::before{background:#865620}
[data-qi-tag="Ăn"]::before{background:#3b596c}
.bnv-o[data-qi-tag]:has(.ui-item-lock)::before{inset:18px auto auto 1px}
[data-qi-tag="Luyện"]::before{background:#54417c}
/* A vector avoids missing emoji fonts in the Android web view. */
[data-qi-tag][data-qi-craft]::before{
  content:attr(data-qi-craft);display:inline-block;vertical-align:middle;
  height:15px;min-width:15px;line-height:15px;padding:0 2px 0 15px;
  background:#80450f url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGcgZmlsbD0iI2ZmZjllNyI+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMCAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSg0NSAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSg5MCAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSgxMzUgMTIgMTIpIi8+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMTgwIDEyIDEyKSIvPjxyZWN0IHg9IjEwIiB5PSIxIiB3aWR0aD0iNCIgaGVpZ2h0PSI1IiByeD0iLjciIHRyYW5zZm9ybT0icm90YXRlKDIyNSAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSgyNzAgMTIgMTIpIi8+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMzE1IDEyIDEyKSIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTIiIHI9IjYuMyIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmOWU3IiBzdHJva2Utd2lkdGg9IjQuNyIvPjwvZz48L3N2Zz4=") 1px center/13px 13px no-repeat;
}
[data-qi-tag][data-qi-craft=""]::before{padding-right:0}
.bnv .bnv-ds[data-qi-foundation]{display:flex;flex-direction:column;reading-flow:flex-visual}
.bnv .bnv-ds[data-qi-foundation]>div{flex-shrink:0}
.bnv [data-qi-foundation]>[data-qi-time]{order:1}
.bnv [data-qi-foundation]>[data-qi-rate]~div:not([data-qi-time]){order:2}
.bnv div[data-qi-time]{flex-wrap:wrap;row-gap:2px;cursor:pointer}
.bnv div[data-qi-time]>dd{border-bottom:1px dotted currentColor;color:#146353}
.bnv div[data-qi-late]>dd{color:var(--chu-do,#922721)}
.bnv .bnv-tiles:has(>[data-qi-time][aria-expanded="true"])::after,
.bnv .bnv-ds>div[data-qi-time][aria-expanded="true"]::after{
 content:attr(data-qi-time);white-space:pre-line;flex:1 1 100%;font-size:.91em;
 padding:4px 7px;line-height:1.42;background:#99825a12;border-inline-start:2px solid #988355;
}
.bnv .bnv-tiles[data-qi-detail]:has(>[data-qi-time][aria-expanded="true"])::after{
 content:attr(data-qi-detail);order:1;grid-column:1/-1;overflow-wrap:anywhere;
}
`;
function fold(e) {
  if (e.type === 'keydown' && !['Enter',' '].includes(e.key)) return;
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget;
  el.setAttribute('aria-expanded',String(el.getAttribute('aria-expanded')!=='true'));
}
function decorate() {
  const card = document.querySelector('.bnv');
  if (!card) return;
  for (const dt of card.querySelectorAll('.bnv-ds dt,.bnv-tiles dt')) {
    if (dt.textContent !== ROW || !prognosis) continue;
    const el = dt.parentElement;
    // The game's stat hook only covers combat rows. Keep those nodes in
    // React's control and place the estimate after the annual rate via CSS.
    const group = el.parentElement;
    const rate = Array.from(group.children).find(row =>
      row.querySelector('.character-rate-info') ||
      /^(Cultivation( \/ yr)?|Tu (?:luyện|vi)( \/ năm)?)$/i.test(row.querySelector('dt')?.textContent?.trim() || '')
    );
    group.toggleAttribute('data-qi-foundation',!!rate);
    if(group.classList.contains('bnv-tiles'))group.dataset.qiDetail=prognosis.detail;
    if (rate) rate.toggleAttribute('data-qi-rate',true);
    if (!el.hasAttribute('data-qi-time')) {
      el.addEventListener('click',fold);
      el.addEventListener('keydown',fold);
      el.setAttribute('role','button');
      el.setAttribute('aria-expanded','false');
      el.tabIndex = 0;
    }
    el.dataset.qiTime = prognosis.detail;
    el.toggleAttribute('data-qi-late',prognosis.value.startsWith('!'));
    el.setAttribute('aria-label', ROW + ' ' + prognosis.value + '. ' + prognosis.detail);
  }
}
// Store complete native .vkt exports outside the game's slots and rollback
// stores. Only a confirmed restore may call the game's importer.
let qiSaveHistory;
function qiAutosaves(){
  const game=tt.game,base=ID+'.autosaves.1',pref=base+'.minutes';
  const limits={recent:5,pill:1,be_quan:1,dot_pha:1,undo:2};
  const names={year:'Lịch sử trò chơi',pill:'Trước khi dùng đan',be_quan:'Trước khi bế quan',dot_pha:'Trước khi đột phá',undo:'Trước khi khôi phục',recent:'Tự động lưu',manual:'Vừa lưu'};
  const unavailable='Không thể tự động lưu. Hãy kiểm tra dung lượng thiết bị hoặc vào Tiến trình → Lưu.';
  const invalid='Trò chơi không xác minh được bản lưu này. Hãy thử bản khác.';
  const one='Chế độ Tuyệt Mệnh không hỗ trợ tự động lưu của mod.';
  const blocked='Hãy hoàn tất thao tác hiện tại và xử lý các cảnh báo lưu game trước.';
  const fault=text=>{throw new Error(text)};
  const setting=()=>{const n=localStorage.getItem(pref);return ['0','1','5','10'].includes(n)?Number(n):5};
  let minutes=safe('autosave preference',setting,0),rows=[],root,initialized=false;
  let working=false,warning='',message='',timer,lastRun,lastAt=0,retryAfter=0,operation=Promise.resolve();
  const epoch=r=>r&&JSON.stringify([r.banDo,r.seed,r.kiep,r.xuatPhat,r.namBatDau]);
  const isTrial=()=>safe('save mode',()=>!!sessionStorage.getItem('tu-tien:mods.trial'),true);
  function problem(restore=false,form=false){
    const s=tt.state(),r=s.run;
    if(game.oneLifeActive||r?.difficulty==='oneLife')return one;
    if(isTrial())return 'Tạm ngừng tự động lưu khi chơi trên bản thử.';
    if(game.locked||game.stepping||s.saveLock||s.saveFailed||s.saveWarning||s.error||
       s.lostRun||game.heldRun||game.missingMods?.length||r?.ketThuc||s.summary||
       s.realmSummary||s.realmOpportunityNotice||r?.tran||(!form&&game.busy)||
       safe('startup check',()=>localStorage.getItem('tu-tien:mods.booting'),true))return blocked;
    if(!r&&!restore)return 'Hãy bắt đầu hoặc tiếp tục một kiếp để tự động lưu.';
    return '';
  }
  // Each write, its read-back check and eviction share one transaction.
  // Keep the list light even if late-game save files are large.
  function open(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(base,1);
      let stopped=false;
      const fail=()=>{stopped=true;clearTimeout(wait);reject(Error(unavailable))};
      const wait=setTimeout(fail,8000);
      req.onerror=req.onblocked=fail;
      req.onupgradeneeded=()=>{
        req.result.createObjectStore('list',{keyPath:'id',autoIncrement:true});
        req.result.createObjectStore('files');
      };
      req.onsuccess=()=>{
        clearTimeout(wait);
        if(stopped)req.result.close();else resolve(req.result);
      };
    });
  }
  async function db(mode,id,entry){
    const conn=await open();
    try{return await new Promise((resolve,reject)=>{
      const tx=conn.transaction(['list','files'],mode==='read'?'readonly':'readwrite',
        mode==='read'?undefined:{durability:'strict'});
      const watch=setTimeout(()=>{try{tx.abort()}catch{}reject(Error(unavailable))},15000);
      const list=tx.objectStore('list'),files=tx.objectStore('files');
      let result;
      tx.oncomplete=()=>{clearTimeout(watch);resolve(result)};
      tx.onabort=()=>{clearTimeout(watch);reject(Error(unavailable))};
      if(mode==='read'){
        const req=id?files.get(id):list.getAll();
        req.onsuccess=()=>{result=req.result};
      }else if(mode==='delete'){
        list.delete(id);files.delete(id);
      }else{
        const {text,...header}=entry;
        const next=(request,fn)=>{
          request.onsuccess=()=>{
            try{fn(request.result)}catch{try{tx.abort()}catch{}reject(Error(unavailable))}
          };
        };
        next(list.add(header),key=>{
          next(files.add(text,key),()=>next(files.get(key),saved=>{
            if(saved!==text){tx.abort();return}
            next(list.getAll(),all=>{
              const same=all.filter(x=>x.group===entry.group);
              // Never evict the user's selected undo point to make room.
              const trim=same.filter(x=>x.id!==id&&x.id!==key).slice(0,Math.max(0,same.length-limits[entry.group]));
              for(const x of trim){list.delete(x.id);files.delete(x.id)}
              result=all.filter(x=>!trim.includes(x));
            });
          }));
        });
      }
    })}finally{conn.close()}
  }
  function verify(text,row){
    const data=typeof text==='string'&&text&&tt.core.index.unpackSave(text);
    const r=data?.run;
    if(!data?.meta||data.suspect||r?.ketThuc||r?.difficulty==='oneLife'||r?.tran?.pvp||
       (epoch(r)??null)!==row.life||(r?.nam??null)!==row.year||
       (data.meta.saveSlot??null)!==row.slot||data.meta.kiep!==row.lives)fault(invalid);
    return data;
  }
  // These are the game's own recent year marks. Read only complete,
  // verified pairs from the current life. Never write to the rollback store.
  const rollback=tt.src['game/rollback'],codec=tt.core['kernel/save'];
  let years=[],searchRun,searchSlot;
  const canFind=typeof rollback?.listYearMarks==='function'&&typeof codec?.parseStored==='function';
  const sameGame=()=>!!searchRun&&searchRun===tt.state().run&&searchSlot===tt.state().meta.saveSlot;
  async function findYears(){
    const s=tt.state();
    if(!canFind||problem()){message=problem()||'Không xem được lịch sử theo năm.';return}
    years=[];searchRun=s.run;searchSlot=s.meta.saveSlot;
    const marks=await rollback.listYearMarks();
    if(problem()||!sameGame()){message='Tiến trình đã thay đổi. Hãy kiểm tra lại.';return}
    for(const mark of marks.slice(0,3)){
      try{
        if(mark.kiep!==s.run.kiep||!Number.isInteger(mark.year)||!Number.isFinite(mark.at))continue;
        let bad=false;
        const parse=k=>typeof mark.data?.[k]==='string'?codec.parseStored(mark.data[k],k,()=>{bad=true}):null;
        const r=parse(codec.KEY_RUN),m=parse(codec.KEY_META);
        if(bad||!m||!r||r.ketThuc||r.tran?.pvp||r.difficulty==='oneLife'||r.difficulty!==s.run.difficulty||
           m.saveSlot!==s.meta.saveSlot||m.kiep!==s.meta.kiep||epoch(r)!==epoch(s.run)||
           r.nam>s.run.nam||Math.floor(r.nam)!==mark.year)continue;
        const x=entryFor('year',r,m,tt.core.index.packSave(m,r),mark.at);
        x.id='year-'+mark.year;
        years.push(x);
      }catch{} // An unusable year must not hide another valid record.
    }
    years.sort((a,b)=>b.year-a.year);
    message=years.length?'Lịch sử của kiếp này. Năm gần nhất có thể trùng với tiến trình hiện tại. Hãy xuất những bản muốn giữ trước khi khôi phục.':
      'Không tìm thấy năm nào phù hợp trong lịch sử kiếp này.';
  }
  function pillHint(){
    if(game.oneLifeActive||tt.state().run?.difficulty==='oneLife')return 'Không thể tải lại kiếp ở chế độ Tuyệt Mệnh.';
    if(isTrial())return 'Đang dùng bản thử. Sẽ không tạo bản sao lưu.';
    return minutes?'Quiet Insight sẽ cố lưu trước khi dùng vật phẩm.':'Đã tắt tự động lưu. Hãy lưu trước nếu muốn quay lại lúc này.';
  }
  async function beforePill(start){
    const current=()=>start&&tt.state().run===start;
    if(!current()||working)return false;
    if(!minutes||game.oneLifeActive||start.difficulty==='oneLife'||isTrial())return true;
    working=true;
    try{
      let saved=false;
      await queue(async()=>{
        if(!current()||problem(false,true))return;
        await put('pill');saved=true;
      });
      if(!current())return false;
      if(saved)return true;
      return await mod.ui.confirm({title:'Chưa tạo được bản sao lưu',text:'Quiet Insight không lưu được tiến trình hiện tại. Vẫn dùng vật phẩm này?',ok:'Vẫn dùng'})&&current();
    }catch{return false}finally{working=false;reset();render()}
  }

  function capture(kind){
    const why=problem(kind==='undo',kind==='be_quan'||kind==='dot_pha'||kind==='pill');
    if(why)fault(why);
    const {run:r,meta}=tt.state();
    return entryFor(kind,r,meta,game.exportSave(),Date.now());
  }
  function entryFor(kind,r,meta,text,at){
    const entry={at,kind,group:kind==='manual'?'recent':kind,
      name:r?(tt.core.index.personName?.(r.nhanVat)||r.nhanVat.ten):'Giữa hai kiếp',life:epoch(r)??null,year:r?.nam??null,
      number:r?.kiep,lives:meta.kiep,slot:meta.saveSlot??null,
      stones:r?.nhanVat?.linhThach,
      realm:r?(tt.core.index.tenCanhGioi?.(r.nhanVat.canhGioi,r.nhanVat.tieuCanhGioi)||tt.core.index.canhGioi(r.nhanVat.canhGioi)?.ten):'',text};
    verify(entry.text,entry);
    return entry;
  }
  function report(e){
    const detail=[one,blocked,invalid].includes(e?.message)?e.message:unavailable;
    if(detail===unavailable)retryAfter=Date.now()+60000;
    if(!warning)safe('autosave notification',()=>mod.ui.toast(detail));
    warning=detail;
  }
  function queue(task){
    operation=operation.then(task).catch(report).finally(()=>safe('autosave list',render));
    return operation;
  }
  async function refresh(){
    rows=await db('read');
    if(!initialized){
      const r=tt.state().run,x=rows.filter(a=>a.group==='recent').at(-1);
      if(r&&x&&x.life===epoch(r)&&x.year===r.nam&&x.slot===(tt.state().meta.saveSlot??null)){
        lastRun=r;lastAt=Math.min(x.at,Date.now());
      }
      initialized=true;warning='';
    }
    plan();
  }
  async function put(kind,protect){
    const before=tt.state().run,entry=capture(kind);
    rows=await db('write',protect,entry);
    retryAfter=0;
    if(entry.group==='recent'){lastRun=before;lastAt=entry.at}
    warning='';
    if(kind==='manual')message='Đã lưu trên thiết bị này.';
  }
  // Throttle by real time, not number of actions or in-game years. No
  // repeat writes for idle characters. An unsafe period defers the timer.
  function plan(){
    if(timer||!minutes||!initialized||working)return;
    const r=tt.state().run;
    if(!r||r===lastRun||r.ketThuc||r.difficulty==='oneLife'||game.locked||isTrial())return;
    const due=Math.max(retryAfter,epoch(r)===epoch(lastRun)?lastAt+minutes*60000:0);
    timer=setTimeout(()=>{
      timer=null;
      if(!minutes||working||document.hidden||tt.state().run===lastRun)return;
      if(problem()){
        if(game.stepping||safe('khởi động tự động lưu',()=>localStorage.getItem('tu-tien:mods.booting')))plan();
        return;
      }
      queue(async()=>{
        if(!minutes||working||problem()||tt.state().run===lastRun)return;
        try{await put('recent')}catch(e){retryAfter=Date.now()+60000;report(e)}
        plan();
      });
    },Math.max(650,due-Date.now()));
  }
  function reset(){clearTimeout(timer);timer=null;plan()}
  function changed(s,prev){
    if(!minutes||working)return;
    const r=s.run,old=prev?.run,kind=r?.active?.waiting?.kind;
    if((kind==='be_quan'||kind==='dot_pha')&&kind!==old?.active?.waiting?.kind&&Date.now()>=retryAfter&&
       r&&old&&epoch(r)===epoch(old)&&!problem(false,true)){
      // Save only the game's actual pending preparation screen. Do not
      // synthesize encounters or interrupt the native choice transaction.
      queue(async()=>{
        if(minutes&&!working&&tt.state().run===r&&!problem(false,true))await put(kind);
      });
    }
    if(r!==old&&epoch(r)!==epoch(old))reset();else plan();
  }
  const date=x=>new Date(x.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const label=x=>x.name+(x.life?' · Kiếp '+x.number+' · Năm '+Math.floor(x.year):' · '+x.lives+' kiếp');
  async function restore(x,text){
    const start=tt.state(),data=verify(text,x);
    if(problem(true)){message=problem(true);return}
    const different=x.slot!==(start.meta.saveSlot??null);
    if(!await mod.ui.confirm({title:'Khôi phục bản lưu này?',text:label(x)+' · '+date(x)+'. '+
       (different?'Bản sao này thuộc ô lưu khác. ':'')+
       (x.kind==='year'?'Khôi phục có thể xóa lịch sử những năm sau đó trong game. ':'')+
       'Bản này sẽ thay thế ô lưu hiện tại, kể cả tiến trình qua các kiếp. Bản sao tiến trình hiện tại sẽ được giữ trong mục Trước khi khôi phục.',ok:'Khôi phục'}))return;
    const stillCurrent=()=>!problem(true)&&root?.isConnected&&root.open&&tt.state().run===start.run&&tt.state().meta===start.meta;
    if(!stillCurrent()){message='Tiến trình đã thay đổi. Hãy chọn lại bản lưu.';return}
    await put('undo',x.id);
    if(!stillCurrent()){message='Tiến trình đã thay đổi. Hãy chọn lại bản lưu.';return}
    const error=game.importSave(text),s=tt.state();
    if(error){message=String(error);return}
    lastRun=s.run;lastAt=Date.now();
    if(s.saveFailed||s.saveWarning||s.saveLock||epoch(s.run)!==epoch(data.run)||s.run?.nam!==data.run?.nam||s.meta.kiep!==data.meta.kiep||s.meta.saveSlot!==start.meta.saveSlot){
      warning='Chưa xác nhận được kết quả khôi phục. Hãy giữ bản Trước khi khôi phục và kiểm tra mục Tiến trình.';
      mod.ui.toast(warning);return;
    }
    tt.hud.getState().moCauHinh(false);
    mod.ui.toast('Đã khôi phục '+label(x)+'.');
  }
  async function action(key,x){
    if(working)return;
    working=true;message='';render();
    await queue(async()=>{
      if(key==='find')return findYears();
      if(key==='retry'){
        await refresh();
        if(minutes&&!problem()&&tt.state().run!==lastRun)await put('recent');
        else if(!warning)message='Đã cập nhật lịch sử.';
        else message='Khi muốn thử lại, hãy chọn Lưu ngay.';
        return;
      }
      if(key==='now'){if(problem())message=problem();else await put('manual');return}
      if(key==='delete'){
        if(await mod.ui.confirm({title:'Xóa bản sao này?',text:label(x)+' · '+date(x)+'. Chỉ xóa bản sao lưu này trên thiết bị. Không thể hoàn tác.',ok:'Xóa'})){
          await db('delete',x.id);await refresh();if(warning===invalid)warning='';message='Đã xóa bản sao lưu.';
        }
        return;
      }
      if(x.kind==='year'&&(!sameGame()||problem()||!years.includes(x))){message='Hãy kiểm tra lại các năm trước.';return}
      const text=x.kind==='year'?x.text:await db('read',x.id);
      if(key==='restore')return restore(x,text);
      verify(text,x);
      if(game.oneLifeActive||isTrial())return;
      const file='Quiet-Insight-'+new Date(x.at).toISOString().replace(/[:.]/g,'-')+'.vkt';
      const result=await tt.src['hud/saveFile'].deliverFile(file,text);
      message=result?.text||'Đã hủy xuất tệp.';
      if(result?.text)mod.ui.toast(message);
    });
    working=false;reset();render();
  }
  function add(parent,tag,cls,text){
    const el=document.createElement(tag);el.className=cls;
    if(text!=null)el.textContent=text;
    parent.appendChild(el);return el;
  }
  function button(parent,label,key,fn,disable=false){
    const el=add(parent,'button','qi-hist-'+key,label);
    el.type='button';el.disabled=working||disable;el.onclick=fn;return el;
  }
  function render(){
    if(!root?.isConnected)return;
    const badge=root.querySelector('.qi-hist-state');
    const issue=problem(true);
    badge.textContent=warning?'Kiểm tra bản lưu':issue===one?'Tuyệt Mệnh':minutes?'Mỗi '+minutes+' phút':'Tắt';
    if(!root.open)return;
    const panel=root.querySelector('.qi-hist-body');
    panel.replaceChildren();
    const choices=add(panel,'div','qi-hist-buttons');
    for(const v of [0,1,5,10]){
      const b=button(choices,v?v+' phút':'Tắt','choice',()=>{
        try{localStorage.setItem(pref,String(v));minutes=v;message=v?'':'Đã tạm dừng tự động lưu. Lịch sử vẫn được giữ lại.';reset()}
        catch{message='Không lưu được khoảng thời gian.'}
        render();
      });
      b.setAttribute('aria-pressed',String(minutes===v));
    }
    add(panel,'p','qi-hist-help','Tất cả các ô dùng chung 5 bản lưu gần nhất, gồm cả bản Lưu ngay. Trước khi dùng đan, bế quan hay đột phá, mỗi loại sẽ có một bản sao riêng. Chọn Xuất tệp để giữ bản sao ngoài game.');
    const tools=add(panel,'div','qi-hist-buttons');
    button(tools,'Lưu ngay','now',()=>action('now'),!!problem());
    if(canFind)button(tools,'Tìm các năm trước','find',()=>action('find'),!!problem());
    if(warning===unavailable)button(tools,'Thử lại','retry',()=>action('retry'));
    const note=warning?[warning,message].filter(Boolean).join(' '):message||issue||(!rows.length?(initialized?'Chưa có bản sao.':'Đang kiểm tra bản lưu…'):'');
    add(panel,'p','qi-hist-note',note).setAttribute('role','status');
    for(const x of [...(sameGame()?years:[]),...[...rows].reverse()]){
      const card=add(panel,'section','qi-hist-card');card.dataset.id=x.id;
      if(x.kind==='year')card.classList.add('qi-hist-year');
      const head=add(card,'div','qi-hist-head');
      add(head,'b','',names[x.kind]);add(head,'time','',date(x));
      add(card,'div','qi-hist-name',label(x));
      if(x.realm)add(card,'div','qi-hist-realm',x.realm+(Number.isFinite(x.stones)?' · '+x.stones.toLocaleString('vi-VN',{maximumFractionDigits:0})+' linh thạch':'')+(x.slot!==(tt.state().meta.saveSlot??null)?' · Ô lưu khác':''));
      const buttons=add(card,'div','qi-hist-buttons');
      for(const [key,title] of [['restore','Khôi phục'],['export','Xuất tệp'],['delete','Xóa']])
        if(key!=='delete'||x.kind!=='year')button(buttons,title,key,()=>action(key,x),key==='restore'?!!issue:key==='export'&&(issue===one||isTrial()));
    }
  }
  function mount(){
    const input=document.querySelector('.hud-cau-hinh-chon input[type=file]');
    const row=input?.closest('.hud-cau-hinh-hang');
    if(!row||root?.parentElement===row)return;
    root=add(row,'details','qi-hist');
    const summary=add(root,'summary','');
    add(summary,'strong','','Tự động lưu');add(summary,'span','qi-hist-state');
    add(root,'div','qi-hist-body');
    root.ontoggle=()=>{if(root.open){message='';render();queue(refresh)}else{years=[];searchRun=null}};
    render();
  }
  if(!isTrial())queue(refresh);
  tt.subscribe(changed);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reset()});
  tt.hud.subscribe((state,prev)=>{if(prev?.cauHinhMo&&!state.cauHinhMo){years=[];searchRun=null}});
  return {mount,pillHint,beforePill};
}

function attach() {
  const style = document.createElement('style');
  style.id = 'quiet-insight-styles';
  style.textContent = sheet;
  document.head.appendChild(style);
  const selector=trialCard+',.bnv,.bnv-tt,.mod-ct>.mota,.hud-cau-hinh-chon input[type=file],'+badgeTargets;
  let pending = false;
  function plan() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(()=>{
      pending=false;
      safe('Linh thạch',updateStones);
      safe('thanh lịch luyện',updateTrials);
      safe('thông báo giao hàng',updateDeliveryNotice);
      safe('tổng quan bản mod',qiModOverview);
      safe('tùy chọn tự động lưu',()=>qiSaveHistory?.mount());
      safe('bảng nhân vật',decorate);
      safe('dấu tài nguyên',decorateItems);
      safe('dấu nấu rượu và pha trà',qiStyleBrews);
    });
  }
  const changes = new MutationObserver(records => {
    if(pending) return;
    for (const change of records) {
      if (change.type==='attributes') {
        if (change.target.matches('.qi-item,[data-qi-tag],[data-qi-vessels],[data-tui]')) return plan();
        continue;
      }
      if (change.target.matches?.(trialCard) || change.target.closest?.('.bnv,.bnv-tt,.qi-item,.mod-ct>.mota')) return plan();
      for (const el of change.addedNodes) {
        if (el.nodeType === 1 && (el.matches(selector) || el.querySelector(selector))) return plan();
      }
    }
  });
  changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-tui','class']});
  safe('lịch sử ghé thăm',trackVisits);
  tt.subscribe(()=>{
    cached=null;
    safe('lịch sử ghé thăm',trackVisits);
    if(document.querySelector(selector)) plan();
  });
  plan();
}
function displayHook(name, fn) {
  safe(name+' đăng ký',()=>mod.modify(name,(args)=>{
    const value = args.value;
    if (!live) return value;
    return safe(name,()=>fn(value,args),value);
  }));
}
// Small outlined stars stay legible even on devices without a star glyph.
function starBadge(doc, view) {
  const box=doc.createElement('span');
  box.className='qi-score';
  box.dataset.stars=view.stars;
  const svgNS='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(svgNS,'svg');
  svg.setAttribute('viewBox','0 0 100 20');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',view.stars+' trên 5 sao');
  for(let i=0;i<5;i++) {
    const star=doc.createElementNS(svgNS,'path');
    star.setAttribute('d','M10 1.4 12.7 7 19 7.9 14.4 12.3 15.5 18.6 10 15.6 4.5 18.6 5.6 12.3 1 7.9 7.3 7Z');
    star.setAttribute('transform','translate('+(i*20)+' 0)');
    star.setAttribute('fill',i<view.stars?'#b77b17':'none');
    star.setAttribute('stroke',i<view.stars?'#855407':'#897d65');
    star.setAttribute('stroke-linejoin','round');
    star.setAttribute('stroke-width','1.25');
    svg.appendChild(star);
  }
  const speed=doc.createElement('strong');
  speed.textContent=view.speed;
  box.append(svg,speed);
  return box;
}
function addPlace(host) {
  if (!live || tt.phase === 'boot') return;
  const section = host.closest('details');
  const heading = section?.querySelector('summary');
  const doc = host.ownerDocument;
  let badge, signature, expanded=false;
  function render() {
    const view = safe('place',()=>{
      const here = tt.game.noiView?.()?.slot ?? tt.state().run?.viTri;
      return here ? caveAt(here) : null;
    });
    if (section) section.hidden = !view;
    const next=JSON.stringify(view);
    if (signature===next && badge?.parentElement) return;
    signature=next;
    badge?.remove();
    host.replaceChildren();
    if (!view) return;
    badge=starBadge(doc,view);
    (heading||host).appendChild(badge);
    if (view.warning) {
      const warn=doc.createElement('div');
      warn.className='qi-warn';
      warn.textContent=view.warning;
      host.appendChild(warn);
    }
    if (!view.rate) return;
    const row=doc.createElement('div'),btn=doc.createElement('button'),info=doc.createElement('div');
    row.className='qi-cave-row';
    row.textContent=(view.label?view.label+' · ':view.own?'Động phủ của ngươi · ':'')+
      (view.spring?view.spring+' · ':'')+view.rate;
    info.className='qi-cave-help';
    info.textContent=[
      view.breakdown,
      ...(view.manor?['Hạng này được tính theo cảnh giới hiện tại của ngươi. Nơi được xếp hạng vẫn có thể hết đất xây phủ đệ.']:[]),
      'So sánh tốc độ tu luyện với động phủ thường ở nơi có linh khí trung bình.',
      '0★  Không thể lập động phủ',
      '1★  Chậm hơn trên 15%',
      '2★  Chậm hơn tối đa 15%',
      '3★  Bằng mức chuẩn hoặc nhanh hơn dưới 15%',
      '4★  Nhanh hơn từ 15% đến dưới 40%',
      '5★  Nhanh hơn ít nhất 40%',
      'Xếp hạng này không tính độ an toàn hay xác suất đột phá.',
      ...(gardens?['Linh dược lớn theo hạng lúc gieo. Ở 4 sao, cây lớn nhanh hơn 10%. Ở 5 sao, cây lớn nhanh hơn 25%.']:[])
    ].join('\n');
    btn.type='button';
    function showDetails(){
      info.hidden=!expanded;
      btn.textContent=expanded?'Ẩn chi tiết':'Chi tiết';
      btn.setAttribute('aria-expanded',String(expanded));
    }
    btn.addEventListener('click',ev=>{ev.stopPropagation();expanded=!expanded;showDetails()});
    showDetails();
    row.appendChild(btn);
    host.appendChild(row);
    if (view.herbs) {
      const note=doc.createElement('div');
      note.className='qi-herbs';
      note.textContent=view.herbs;
      host.appendChild(note);
    }
    host.appendChild(info);
  }
  render();
  const stop=tt.subscribe(render);
  return ()=>{stop?.();badge?.remove();};
}
// A battle already has its own copy of the player when the intro opens.
// Rebuild that copy through the same native setup, without starting a turn,
// repeating encounter events or changing the run's random streams.
function qiCombatKey(run,s){
  if(!run||run.ketThuc||!s||s.daGiaoChien!==false||s.hiep!==1||s.ketThuc||
     s.devTest||s.spectate||s.pvp||s.req?.xem||!s.req?.enemyId)return;
  const tower=s.req.tower;
  if(tower){
    if(!run.active&&run.tower?.week===tower.week&&run.tower?.active?.floor===tower.floor)
      return 'vo_nhai_uyen:'+tower.week+':'+tower.floor+':tran';
    return;
  }
  const enc=run.active,w=enc?.waiting;
  if(!enc?.done&&w?.kind==='combat'&&w.data?.enemyId===s.req.enemyId)
    return 'tran:'+enc.id+':'+s.req.enemyId;
}
function qiCombatRebuild(ctx,s,key){
  const L=tt.core.index,run=ctx.run,stream=run.rngKeys?.[key];
  if(!Number.isInteger(stream))return;
  // Setup draws the battle seed once. The battle's own rng has since
  // advanced for enemy gear and intent. Replay the last draw on a local
  // copy using the game's fixed-step RNG, including after a save reload.
  const step=new L.Rng(0);step.next();
  const local=new L.Rng((stream-step.state)>>>0);
  let called=false;
  const replay={...ctx,run:Object.create(run,{tran:{value:undefined}}),
    rng:new L.Rng(ctx.rng.state),rngFor:k=>{
      if(called||k!==key)throw Error('Thiếu dữ liệu thiết lập trận đấu');
      called=true;return local;
    }};
  const next=s.req.tower?L.towerFightPreview(replay,s.req.tower.week):
    L.batDauTran(replay,structuredClone(s.req));
  if(!called||local.state!==stream||replay.rng.state!==ctx.rng.state||!next||
     qiCombatKey(run,next)!==key||JSON.stringify(next.req)!==JSON.stringify(s.req))return;
  if(next.dich.some(d=>d.ma===s.mucTieu))next.mucTieu=s.mucTieu;
  // The original encounter already delivered any queued mod events.
  delete next.modQueue;
  return next;
}
function qiCombatCandidate(ctx,i){
  const n=ctx.run.nhanVat,L=tt.core.index,slot=L.loadoutsOf(n)[i];
  if(!slot?.pieces?.length)return {reason:'Bộ trống'};
  const v=L.previewLoadout(n,ctx.content,i);
  if(!v.ok)return {reason:v.reason||'Không thể dùng bộ này'};
  if(v.skipped?.length){
    const miss=v.skipped[0],name=ctx.content.items.get(miss.item)?.ten||'Mảnh';
    return {reason:'Chưa đủ · '+name+' ('+miss.reason+')'+(v.skipped.length>1?' và '+(v.skipped.length-1)+' mảnh khác':'')};
  }
  if(!v.pieces?.length||v.pieces.length!==slot.pieces.length)return {reason:'Bộ chưa đủ mảnh'};
  return v;
}
function qiCombatCommit(run,s,key,i,plan){
  const L=tt.core.index,fail='Trận đấu đã thay đổi. Hãy đóng cửa sổ và kiểm tra lại.';
  if(!live||tt.state().run!==run||run.tran!==s||qiCombatKey(run,s)!==key)return fail;
  let done=false;
  tt.game.actKinhMach(ctx=>{
    const r=ctx.run,n=r.nhanVat,b=r.tran;
    if(qiCombatKey(r,b)!==key||L.activeLoadout(n)===i)return fail;
    const v=qiCombatCandidate(ctx,i);
    if(v.reason)return v.reason;
    // Scope the usual menu-busy check to this single pre-fight action.
    // Never remove the encounter or change which other actions are allowed.
    const err=L.switchLoadout({...ctx,run:Object.create(r,{active:{value:undefined}})},i);
    if(err)return err;
    if(L.activeLoadout(n)!==i||JSON.stringify(n.kinhMach.manh)!==JSON.stringify(v.pieces))return fail;
    const next=qiCombatRebuild(ctx,b,key);
    if(!next||JSON.stringify(next)!==plan)return fail;
    r.tran=next;done=true;
  });
  if(!done||tt.state().error)return tt.state().error||fail;
}
// Limit forecasts to the same information the native intro makes visible.
function qiCombatOutlook(body,battle){
  if(!(tt.core['combat/view']?.mucThanThuc?.(battle)>0))return;
  const result=tt.core['combat/autoCombat']?.moPhongTran?.(battle,tt.content);
  if(!result)return;
  const rounds=result.nHiep+(result.nHiep===1?' hiệp':' hiệp');
  const loss=Math.round(result.khiHuyetMat);
  const line=result.thang?'Thắng sau '+rounds+(loss>0?' · ~'+loss+' khí huyết bị mất':''):
    result.ketQua?.enemyFled?'Địch bỏ chạy sau '+rounds:'Khó thắng';
  qiNode(body,'div',result.thang?'qi-battle-win':'qi-battle-warn','Dự đoán · '+line);
  const fallen=(result.ketQua?.familiars||[]).filter(x=>x.fell)
    .map(x=>battle.familiars?.find(y=>y.familiarId===x.id)?.name).filter(Boolean);
  if(fallen.length)qiNode(body,'div','qi-battle-warn','Có thể ngã xuống: '+fallen.join(', '));
}
// The native picker hides buttons only. Keep every equipped skill in
// the forecast and identify hidden copies by the game's occurrence key.
function qiBattleSkills(unit){
  const skills=unit.chieu;
  const keys=safe('trạng thái ẩn chiêu',()=>{
    const key=tt.src?.['hud/screens/combat/skillBar']?.HIDDEN_SKILLS_KEY;
    const hidden=key&&tt.state().meta?.settings?.[key];
    const lookup=tt.core['combat/playerAutomation']?.skillKeys;
    if(!Array.isArray(hidden)||!hidden.length||typeof lookup!=='function')return;
    const ids=lookup(skills);
    return new Set(skills.filter(s=>hidden.includes(ids.get(s.id))));
  });
  return skills.filter(s=>s.ten).map(s=>s.ten+(keys?.has(s)?' (đã ẩn)':''));
}

function qiCombatPicker(run,s,key){
  qiModal('Bộ kinh mạch',(host,dialog)=>{
    host.className='qi-battle-list';
    const L=tt.core.index,n=run.nhanVat,active=L.activeLoadout(n);
    const unavailable='Không xác minh được tình thế đầu trận. Vẫn giữ bộ hiện tại.';
    const info=qiNode(host,'div','qi-battle-hint','Đổi bộ không mất lượt. Sau trận đấu, ngươi vẫn dùng bộ mới.');
    info.setAttribute('role','status');
    // A private draft isolates even native familiar and item-set checks.
    const rows=safe('so sánh bộ kinh mạch',()=>read(ctx=>{
      const draft=tt.core['kernel/draft']?.createDraft||structuredClone;
      const r=draft(run),view={...ctx,run:r,meta:draft(tt.state().meta),enc:r.active,
        readCache:new Map(),sharedCache:new Map(),modEvents:[],noticeLines:[]};
      const base=qiCombatRebuild(view,s,key);
      if(!base||JSON.stringify(base)!==JSON.stringify(s))return;
      const sets=L.loadoutsOf(n);
      return sets.map((slot,i)=>{
        if(i===active)return {i,b:s};
        const v=qiCombatCandidate(ctx,i);
        if(v.reason)return {i,reason:v.reason};
        return safe('bộ chiến đấu '+(i+1),()=>{
          const nv=structuredClone(n);
          nv.kinhMach.manh=v.pieces.map(p=>({...p}));nv.kinhMach.activeLoadout=i;
          const local={...view,run:Object.create(r,{nhanVat:{value:nv},log:{value:[]}}),readCache:new Map(),sharedCache:new Map()};
          const back=L.syncFamiliarSlots(local);
          const b=qiCombatRebuild(local,s,key);
          return b?{i,b,back}:{i,reason:unavailable};
        },{i,reason:unavailable});
      });
    }));
    if(!rows){info.textContent=unavailable;return}
    const warn=message=>{info.textContent=message;info.classList.add('qi-battle-warn');dialog.scrollTop=0};
    for(const {i,b,reason,back} of rows){
      const now=i===active,name='Bộ '+(i+1);
      const card=qiNode(host,'div','qi-battle-row'+(now?' qi-battle-active':''));
      const body=qiNode(card,'div','qi-battle-summary');
      qiNode(body,'b','',qiSetLabel(i+1,run)+(now?' · Đang dùng':''));
      if(!b){qiNode(body,'div','qi-battle-warn',reason);continue}
      const unit=b.ta;
      qiNode(body,'span','qi-battle-first',b.diTruoc==='ta'?' · Ngươi ra tay trước':' · Địch ra tay trước');
      safe('dự đoán trận đấu',()=>qiCombatOutlook(body,b));
      qiNode(body,'div','qi-battle-stats',rounded(unit.khiHuyet,1)+' khí huyết · '+rounded(unit.linhLuc,1)+' linh lực · '+rounded(unit.toc,1)+' tốc độ');
      const skills=qiBattleSkills(unit);
      if(skills.length>3){
        const list=qiNode(body,'details','qi-battle-skills');
        qiNode(list,'summary','',skills.length+' chiêu');
        qiNode(list,'div','',skills.join(' · '));
      }else qiNode(body,'div','qi-battle-skills',skills.join(' · ')||'Chỉ có đòn đánh thường');
      if(unit.diemNghich>0)qiNode(body,'div','qi-battle-warn',unit.diemNghich+' điểm nghịch');
      if(back?.length)qiNode(body,'div','qi-battle-warn','Trở về túi ngự linh: '+back.join(', '));
      if(now)continue;
      const plan=JSON.stringify(b);
      const pick=qiButton(card,'Dùng '+name,()=>{
        if(pick.disabled||!dialog.open)return;
        pick.disabled=true;
        const error=safe('đổi bộ kinh mạch',()=>qiCombatCommit(run,s,key,i,plan),unavailable);
        if(error){warn(error);return}
        dialog.close();
      },'qi-combat-pick');
      pick.dataset.set=String(i+1);
    }
    qiButton(host,'Giữ bộ '+(active+1),()=>dialog.close(),'qi-battle-keep');
  });
}
function qiSetupCombatSets(handle){
  const path='hud/screens/combat/CombatIntro',L=tt.core.index,R=tt.React;
  if(typeof R.useSyncExternalStore!=='function'||!handle.patchable(path).some(f=>f.path===path&&f.names?.includes('CombatIntro'))||
     !['loadoutsOf','activeLoadout','previewLoadout','switchLoadout','Rng','batDauTran','syncFamiliarSlots'].every(x=>typeof L[x]==='function')||
     typeof structuredClone!=='function')return;
  handle.patch(path,'CombatIntro',original=>function(props,...rest){
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    const tree=original.call(this,props,...rest);
    if(!ready)return tree;
    return safe('nút đổi bộ',()=>{
      const s=props.s,run=tt.state().run,key=qiCombatKey(run,s),parts=tree?.props?.children;
      if(!key||typeof tt.game.actKinhMach!=='function'||run.tran!==s||L.loadoutsOf(run.nhanVat).length<2||!Array.isArray(parts)||
         (s.req.tower&&typeof L.towerFightPreview!=='function'))return tree;
      const at=parts.findIndex(el=>el?.props?.className?.includes('tran-vao-hanh-dong'));
      if(at<0)return tree;
      const label='Kinh mạch · '+qiSetLabel(L.activeLoadout(run.nhanVat)+1,run);
      const button=R.createElement('button',{type:'button',key:'qi-meridians',className:'qi-combat-sets',
        'aria-haspopup':'dialog',onKeyDown:e=>e.stopPropagation(),
        onClick:e=>{e.stopPropagation();if(tt.state().run===run)safe('bộ chiến đấu',()=>qiCombatPicker(run,s,key))}},
        R.createElement('b',null,label),R.createElement('span',null,'Đổi ›'));
      return R.cloneElement(tree,{},...parts.slice(0,at),button,...parts.slice(at));
    },tree);
  });
}

// Sect leadership. Leadership approval can change many times in one sit.
// A plot is a decision point, not a change to an elder's vote or to trust.
let qiCouncilReady=false,qiEvacReady=false;
const qiSectLeader=st=>st?.kind==='sect'&&st.role==='head';
function qiPlotWarning(st) {
  const due=st.plot?.deadline??st.councilNext;
  return 'Các trưởng lão đang hợp mưu chống ngươi. Hãy về trụ sở tông môn đối mặt với họ'+
    (Number.isFinite(due)?' trước kỳ nghị sự năm '+Math.floor(due):' trước kỳ nghị sự tới')+'.';
}
function qiCouncilNote(ctx){
  if(!qiCouncilReady&&!qiEvacReady)return;
  const leader=qiTreasuryHead(ctx,'sect');
  if(!leader)return;
  const st=leader.st,h=tt.React.createElement,L=tt.core.index;
  const support=L.trust?.(ctx,leader.key);
  const tally=support?.total>0?'Tín nhiệm '+support.yes+'/'+support.total+(support.majority?'':' · Chưa quá bán'):'';
  const due=Number.isFinite(st.councilNext)?'Nghị sự năm '+Math.floor(st.councilNext):'';
  const text=st.plot?qiPlotWarning(st):qiCouncilReady?
    'Khi có âm mưu, bế quan sẽ kết thúc sớm. Hãy về đối mặt với các trưởng lão trước kỳ nghị sự tới.':
    'Đã tắt tự động xuất quan. Nếu không ứng phó với âm mưu, ngươi có thể mất ngôi.';
  const manor=qiEvacReady&&qiReturnAddress(ctx,st.seatSlot);
  const capacity=manor?L.khoSucChua(manor.dest):0;
  const open=manor?Math.max(0,capacity-Object.keys(manor.dest.kho).length):0;
  const address=manor&&(L.tenNoi?.(ctx,ctx.run,manor.home)||'Phủ đệ');
  const detail=manor?'Nếu bị phế, vật phẩm sẽ được chuyển về '+address+' ('+open+' ô '+(open===1?'trống':'trống')+'), phần còn lại vào túi đồ.':
    'Nếu bị phế, hãy kiểm tra vật phẩm trả về trong túi đồ.';
  return h('section',{key:'qi-council',className:'qi-prep','aria-label':'Ngôi Tông Chủ'},
    h('div',{className:'qi-prep-heading'},h('strong',null,'Ngôi Tông Chủ'),h('span',null,[tally,due].filter(Boolean).join(' · '))),
    h('div',{className:'qi-prep-notes',style:{paddingTop:6}},
      h('div',{className:st.plot?'qi-prep-state':undefined},text),qiEvacReady&&h('div',null,detail),qiCouncilReminder(ctx,st,leader.key)));
}
function qiSectHooks(handle,list) {
  const hooks=handle.patchable('core/');
  return list.every(([path,...names])=>hooks.some(p=>p.path===path&&names.every(k=>p.names?.includes(k))));
}
function qiSetupCouncilWatch(handle){
  if(handle.options?.council_alarm===false)return;
  const path='core/progress/be_quan',reg='core/admin/regime';
  if(!qiSectHooks(handle,[[path,'chuanBiBeQuan','nhapDinhSteps','ngoiDinh'],[reg,'startPlot','resolvePlot']]))return;
  const sessions=new WeakMap();
  const pending=ctx=>live&&ctx?.run&&!ctx.run.ketThuc&&
    Object.values(ctx.run.admin||{}).find(s=>qiSectLeader(s)&&s.plot);
  handle.patch(path,'chuanBiBeQuan',original=>function(ctx,...args){
    const quote=original.apply(this,arguments),st=pending(ctx);
    return qiCouncilReady&&quote&&st?{...quote,chan:qiPlotWarning(st).replace(/\.$/,'')}:quote;
  });
  // Track just the two meditation entry points, including continuation and
  // item refining. Lectures, travel, scheduled crafting and combat stay native.
  for(const method of ['nhapDinhSteps','ngoiDinh'])handle.patch(path,method,original=>function*(ctx,...args){
    if(!live||!qiCouncilReady||ctx?.readOnly||!ctx?.run||sessions.has(ctx))
      return yield*original.apply(this,arguments);
    const st=pending(ctx);
    if(st){ctx.run.thongBao=qiPlotWarning(st);return}
    const frame={prior:ctx.run.beQuanDo};
    sessions.set(ctx,frame);
    try{return yield*original.apply(this,arguments)}
    finally{
      sessions.delete(ctx);
      if(frame.letter&&ctx.retreatLetter===frame.letter)ctx.retreatLetter=undefined;
      if(frame.sect&&!ctx.run.ketThuc&&ctx.run.admin?.[frame.sect]?.plot){
        // No offer to go straight back to sleep while the decision is pending.
        if(frame.letter&&ctx.run.beQuanDo!==frame.prior)ctx.run.beQuanDo=frame.prior;
        const message=qiPlotWarning(ctx.run.admin[frame.sect]);
        ctx.run.thongBao=message;
        safe('cảnh báo âm mưu',()=>tt.core.index.log(ctx,message,'system',undefined,{group:'nha',slot:frame.sect}));
      }
    }
  });
  function wake(ctx,key,st){
    if(!live||!qiCouncilReady||ctx?.readOnly||!qiSectLeader(st)||!st.plot||ctx.run.ketThuc)return false;
    const frame=sessions.get(ctx);
    if(!frame)return false;
    frame.sect=key;
    // Use the native urgent-letter exit so unused pills, demon cores and
    // array time are reconciled by the game. Preserve any real letter.
    if(!ctx.retreatLetter&&st.plot.leader)ctx.retreatLetter=frame.letter=st.plot.leader;
    return true;
  }
  handle.patch(reg,'startPlot',original=>function(ctx,key,st,...args){
    const result=original.apply(this,arguments);
    if(result)wake(ctx,key,st);
    return result;
  });
  // Covers an indivisible time span (e.g. refining a long-duration item)
  // that processes more than one term before the engine can stop the clock.
  handle.patch(reg,'resolvePlot',original=>function(ctx,key,how){
    if(how==='vang'&&wake(ctx,key,ctx?.run?.admin?.[key]))return;
    return original.apply(this,arguments);
  });
  qiCouncilReady=true;
  handle.log?.('Tông Chủ · Đã bật cảnh báo khi bế quan');
}

// A paid improvement stays with its original sect. Only tangible goods
// actually returned by releaseSeatCave may move into the player's manor.
function qiSiteRecord(ctx,slot,dp){
  const now=ctx.run.nam,record={slot,year:now,zones:{}};
  for(const k of ['fieldLevel','storageLevel','extraStorageSlots'])
    if(Number.isSafeInteger(dp[k])&&dp[k]>0)record[k]=dp[k];
  const paid=dp.teleportPaid??dp.truyenTong?.pham;
  if(typeof paid==='string')record.teleportPaid=paid;
  for(const k of ['pond','coop','brew'])if(Array.isArray(dp[k])&&dp[k].length)
    record.zones[k]=dp[k].length;
  // Pause the timers while the player is out of office. Ripe produce is
  // already in the evacuation and must never appear a second time.
  record.crops=dp.linhDien.filter(b=>b.chinNam>now&&Number.isFinite(b.chinNam))
    .map(b=>({...b}));
  record.brews=(dp.brew||[]).map(b=>b&&b.readyAt>now&&Number.isFinite(b.readyAt)?{...b}:null);
  return record;
}
function qiReturnAddress(ctx,slot){
  const L=tt.core.index,clan=L.clanAdmin?.(ctx),home=clan?.st?.seatSlot;
  if(!home||home===slot||!['head','ancestor'].includes(clan.st.role))return;
  const dest=L.dongPhuTai(ctx,home);
  if(dest?.kho&&dest===clan.st.seatCave)return {home,dest};
}
function qiEvacPlan(ctx,key,st){
  const L=tt.core.index,dp=st.seatCave,slot=st.seatSlot,run=ctx.run;
  if(!slot||!dp?.kho||!Array.isArray(dp.linhDien)||!Number.isFinite(run.nam))return;
  const record=qiSiteRecord(ctx,slot,dp);
  const plan={record,slot,count:0,left:0};
  const address=qiReturnAddress(ctx,slot);
  if(!address||address.dest===dp||address.dest.kho===dp.kho)return plan;
  const {home,dest}=address;
  const cap=L.khoSucChua(dest),stock={...dest.kho};
  if(!Number.isSafeInteger(cap)||cap<1)return plan;
  const goods=Object.entries(dp.kho);
  for(const bed of dp.linhDien)if(bed.chinNam<=run.nam)goods.push([bed.item,1]);
  goods.push(...L.estateLeftovers(ctx,dp));
  for(const id of dp.formations??[])goods.push([id,1]);
  if(dp.truyenTong?.item)goods.push([dp.truyenTong.item,1]);
  const rest={};
  for(const [id,n] of goods){
    if(!ctx.content.items.has(id)||!Number.isSafeInteger(n)||n<1)return {record,slot,count:0};
    if(L.storageHasRoom(stock,cap,id)&&Number.isSafeInteger((stock[id]??0)+n)){
      stock[id]=(stock[id]??0)+n;plan.count+=n;
    }else{rest[id]=(rest[id]??0)+n;plan.left+=n}
  }
  if(!plan.count)return plan;
  // Native return handles overflow (including a full pouch), treasury
  // accounting and cleanup. Previously placed items never enter this list.
  plan.residual={...dp,kho:rest,linhDien:[],formations:[],truyenTong:undefined,pond:[],coop:[],brew:[]};
  return {...plan,dest,stock,home};
}
function qiRestoreSite(ctx,slot,dp){
  const run=ctx.run,site=tt.core.index.seatOwnerAt(ctx,slot);
  if(!qiSectLeader(site?.st)||site.st.seatCave!==dp||site.st.seatSlot!==slot)return;
  const dir=run.modData?.[ID]?.sectSites,record=dir?.[site.key];
  if(!record||record.slot!==slot||record.year>run.nam)return;
  if(run.destroyedSects?.some?.(x=>x.slot===slot&&x.year>=record.year)){delete dir[site.key];return}
  // Called only on first creation of a fresh, empty seat cave. Never merge
  // into a pre-existing cave or restore a stockpile or a formation fund.
  if(dp.linhDien?.length||Object.keys(dp.kho||{}).length||dp.pond||dp.coop||dp.brew)return;
  const elapsed=run.nam-record.year,patch={};
  for(const k of ['storageLevel','fieldLevel','extraStorageSlots'])
    if(Number.isSafeInteger(record[k])&&record[k]>0)patch[k]=record[k];
  if(record.teleportPaid)patch.teleportPaid=record.teleportPaid;
  for(const k of ['pond','coop','brew']){
    const n=record.zones?.[k];
    if(Number.isInteger(n)&&n>0&&n<=32)patch[k]=Array(n).fill(null);
  }
  patch.linhDien=record.crops.filter(b=>ctx.content.items.has(b.item))
    .map(b=>({...b,...Number.isFinite(b.sownAt)&&{sownAt:b.sownAt+elapsed},chinNam:b.chinNam+elapsed}));
  if(patch.brew)record.brews.forEach((b,i)=>{
    if(b&&i<patch.brew.length&&ctx.content.brewRecipes.has(b.recipe))
      patch.brew[i]={...b,readyAt:b.readyAt+elapsed};
  });
  Object.assign(dp,patch);
  delete dir[site.key];
  if(!Object.keys(dir).length)delete run.modData[ID].sectSites;
  tt.core.index.log(ctx,'Đã mở lại động phủ tông môn và khôi phục các nâng cấp đã mua. Cây trồng và các mẻ đang ủ tiếp tục từ lúc dừng.','system',undefined,{group:'nha',slot});
}
function qiSetupEvacuation(handle){
  if(handle.options?.sect_cave===false)return;
  const path='core/admin/seat_cave',reg='core/admin/regime',L=tt.core.index;
  if(!qiSectHooks(handle,[[path,'releaseSeatCave','ensureSeatCave'],[reg,'resolvePlot']])||
     !['estateLeftovers','storageHasRoom','khoSucChua','seatOwnerAt','dongPhuTai','clanAdmin'].every(k=>typeof L[k]==='function'))return;
  const removed=new WeakSet();
  handle.patch(reg,'resolvePlot',original=>function(ctx,key,how){
    const st=ctx?.run?.admin?.[key];
    if(!live||!qiEvacReady||ctx?.readOnly||ctx?.run?.ketThuc||!qiSectLeader(st)||!st.plot||
       (how!=='vang'&&how!=='tran_thua'))return original.apply(this,arguments);
    removed.add(st);
    try{return original.apply(this,arguments)}finally{removed.delete(st)}
  });
  handle.patch(path,'releaseSeatCave',original=>function(ctx,key,st){
    if(!live||!qiEvacReady||!removed.has(st)||ctx.readOnly||ctx.run.ketThuc||ctx.run.admin?.[key]!==st)
      return original.apply(this,arguments);
    const plan=safe('kế hoạch trả vật phẩm',()=>qiEvacPlan(ctx,key,st));
    if(!plan)return original.apply(this,arguments);
    const old=st.seatCave;
    if(plan.residual)st.seatCave=plan.residual;
    let result;
    try{result=original.apply(this,arguments)}
    finally{if(plan.residual&&st.seatCave===plan.residual)st.seatCave=old}
    if(st.seatCave)return result;
    if(plan.dest)Object.assign(plan.dest.kho,plan.stock);
    const data=((ctx.run.modData??={})[ID]??={});
    (data.sectSites??={})[key]=plan.record;
    safe('thông báo trả vật phẩm',()=>{
      const where=plan.home&&(L.tenNoi?.(ctx,ctx.run,plan.home)||ctx.world.info(plan.home)?.ten);
      const text=plan.count?plan.count+' vật phẩm đã chuyển đến '+(where||'phủ đệ của ngươi')+'. '+
        (plan.left?plan.left+' vật phẩm còn dư đã trả về túi đồ. ':''):'Hãy kiểm tra vật phẩm trả về trong túi đồ. ';
      L.log(ctx,'Động phủ tông môn · '+text+'Giành lại ngôi tại đây để dùng lại các công trình đã mua.','system',undefined,{group:'nha',slot:plan.slot});
    });
    return result;
  });
  handle.patch(path,'ensureSeatCave',original=>function(ctx,slot){
    if(!live||!qiEvacReady||ctx?.readOnly||!ctx?.run?.modData?.[ID]?.sectSites||ctx.run.ketThuc)
      return original.apply(this,arguments);
    const existed=tt.core.index.dongPhuTai(ctx,slot);
    const dp=original.apply(this,arguments);
    if(dp&&!existed)safe('mở lại động phủ tông môn',()=>qiRestoreSite(ctx,slot,dp));
    return dp;
  });
  qiEvacReady=true;
  handle.log?.('Tông Chủ · Đã bật chuyển vật phẩm về phủ khi bị phế');
}

// Snapshot of the selected council. Never advance a year, meet a virtual
// seat, call an action or write to the run while painting this panel.
function qiTrustData(ctx,key){
  const run=ctx?.run,st=run?.admin?.[key],L=tt.core.index;
  if(!st||!['sect','clan'].includes(st.kind)||!L.councilMembers||!L.trust)return;
  const A=tt.core['balance/admin']||L.adminBalance||{},S=tt.core['balance/social']||{};
  const social=tt.core['character/place_social'],kin=tt.core['admin/kin'];
  const {kind,role}=st,clan=kind==='clan',head=role!=='ancestor';
  // In 0.3.4b policies still affected an ancestor. Later versions
  // introduced shiftCouncilMood and skip ordinary affinity changes.
  const applyPolicy=head||typeof L.shiftCouncilMood!=='function';
  const ids=L.councilMembers(ctx,key),{yes,total}=L.trust(ctx,key),threshold=A.TRUST_AFFINITY??50;
  const signed=v=>v>0?'+'+v:String(v),label={power:'Thế lực',wealth:'Tài nguyên',defense:'Phòng thủ',prestige:'Uy danh'};
  if(clan)Object.assign(label,{power:'Nhân đinh',wealth:'Gia sản',defense:'Phòng hộ',prestige:'Danh vọng'});
  const term=st.termStart??st.since,bonus=st.depositBonus?.term===term?st.depositBonus:null;
  const cap=A.DEPOSIT_CAP??5,given=bonus?.given??0,spent=bonus?.stones??0;
  const step=(A.DEPOSIT_STEP??0.1)*L.standardUpkeep(ctx,key);
  // The native award uses floor(stones / step). Round only the final
  // integer payment. For a clan, even a single step can be fractional.
  let cost=given>=cap?0:Math.max(0,Math.ceil(cap*step-spent));
  if(given<cap&&step>0){
    if(cost>0&&Math.floor((spent+cost-1)/step)>=cap)cost--;
    if(Math.floor((spent+cost)/step)<cap)cost++;
  }
  const block=head?L.actBlock(ctx,key,st):L.placeBlock(ctx,key,st);
  const deposit={cap,given,step,spent,cost,block:block||null,balance:run.nhanVat.linhThach};

  // Use the game's policy tables. Only descendants receive shrine and
  // lineage effects. Guests and partners still get council-wide bonuses.
  const policies=[],effects=[],groups={all:'cho tất cả',adult:'cho hậu duệ trưởng thành',legit:'cho dòng chính',cadet:'cho các chi khác'};
  const definitions=L.kindOf(st).policies;
  for(const [k,def] of Object.entries(definitions)){
    if(!applyPolicy||(!def.affinity&&!def.group))continue;
    const level=L.policyLevel(st,k),name=L.policyLevelLabel(st,k,level)||L.policyName(st,k);
    const delta=def.affinity?.[level]??0,impact=[];
    if(def.affinity){
      effects.push({name,amount:delta,group:'base'});
      impact.push(signed(delta));
    }
    for(const [group,values] of Object.entries(def.group||{})){
      const amount=values[level]??0;
      effects.push({name,amount,group});
      impact.push(signed(amount)+' '+groups[group]);
    }
    const trade=[];
    for(const [prop,what] of [['upkeep','bổng lộc'],['income','thu nhập']]){
      const mult=def[prop]?.[level];
      if(Number.isFinite(mult)&&mult!==1)trade.push(signed(Math.round((mult-1)*100))+'% '+what);
    }
    for(const [stat,values] of Object.entries(def.stat||{})){
      const n=values[level];
      if(n)trade.push(signed(n)+' '+(label[stat]||stat)+' mục tiêu');
    }
    policies.push(L.policyName(st,k)+' · '+name+' '+impact.join(', ')+(trade.length?' ('+trade.join(', ')+')':''));
  }
  if(!applyPolicy)policies.push('Lão Tổ · Tạm ngưng tác động của chính sách thông thường lên hảo cảm');
  const shrine=clan?(st.works?.shrine?.level??0)*(A.SHRINE_AFFINITY??1):0;
  const issued=st.goodsIssued?.term===term&&st.goodsIssued?.n>0?(A.GOODS_ISSUE_AFFINITY??1):0;
  if(shrine)policies.push('Gia từ '+signed(shrine)+' cho hậu duệ');
  if(issued)policies.push('Phát vật phẩm kỳ này '+signed(issued)+' cho tất cả');
  const family=new Set(clan?L.kinMembers(ctx):[]);
  const overall=applyPolicy?L.policyAffinity(st):0;
  const policyFor=(id,npc)=>{
    const child=family.has(id)&&kin.isPlayerKid(npc),legit=child&&kin.isLegit(ctx,id);
    const active={base:true,all:true,adult:child&&L.ageOf(ctx,id)>=(A.CLAN_ADULT_AGE??16),legit,cadet:child&&!legit};
    const changes=effects.filter(e=>e.amount&&active[e.group]);
    // Match closeTerm's individual caps, including a shrine before a
    // negative group effect and any goods issued after those effects.
    let after=npc.haoCam,clipped=false;
    const add=d=>{
      if(!d)return;
      const raw=after+d;
      after=Math.min(100,Math.max(-100,raw));
      if(raw!==after)clipped=true;
    };
    add(overall);
    if(child)add(shrine);
    for(const group of ['all','adult','legit','cadet'])
      add(changes.reduce((sum,e)=>e.group===group?sum+e.amount:sum,0));
    add(issued);
    const lines=changes.filter(e=>e.group==='base').map(e=>e.name+' '+signed(e.amount));
    if(child&&shrine)lines.push('Gia từ '+signed(shrine));
    for(const group of ['all','adult','legit','cadet'])
      for(const e of changes)if(e.group===group)lines.push(e.name+' '+signed(e.amount));
    if(issued)lines.push('Vật phẩm '+signed(issued));
    if(clipped)lines.push('đã áp dụng giới hạn hảo cảm');
    return {policy:+(after-npc.haoCam).toFixed(6),details:lines.join(' · ')};
  };

  // giftChoices computes room independently from its item rows. The
  // private, empty pouch skips hundreds of item previews per voter.
  const gifts={...ctx,readOnly:true,run:{...run,nhanVat:{...run.nhanVat,tuiDo:{}}},readCache:new Map(),sharedCache:new Map()};
  const schools=L.playerSchools?.(ctx),difficulty=tt.core['balance/difficulty']?.DIFFICULTY?.affinity??1;
  const socialFor=(id,npc)=>{
    const loc={kind:'npc',id},resolved=L.resolvePerson(ctx,loc);
    const refusal=tt.core['character/house_reception']?.houseRefusal?.(ctx,resolved);
    const gift=L.giftChoices(gifts,loc);
    if(!gift||refusal||social?.isMinor?.(ctx,resolved))
      return {giftRoom:null,giftCeiling:null,pointers:refusal||'Không khả dụng'};
    const giftRoom=gift?.room??null;
    const giftCeiling=gift&&L.isUnfamiliarBond(npc)?(S.SOCIAL_GIFT_CEIL??40):null;
    const debate=L.debateStatus(ctx,{realm:npc.canhGioi,foe:false,lastDebateYear:npc.lastDebateYear});
    let pointers='Không khả dụng',lesson;
    if(debate){
      const mode=debate.kind,title={down:'Chỉ điểm',even:'Luận đạo',up:'Thỉnh giáo'}[mode];
      const min=mode==='up'?(S.DEBATE_MIN_AFFINITY_UP??10):mode==='even'?(S.DEBATE_MIN_AFFINITY_EVEN??3):0;
      const raw=S.DEBATE_AFFINITY?.[mode]??{down:6,even:3,up:2}[mode];
      const gain=+(Math.min(100-npc.haoCam,Math.max(1,Math.round(raw*difficulty)))).toFixed(2);
      const school=social?.schoolOf?.(ctx,id,npc);
      const why=debate.blocked?'đợi '+Math.ceil(debate.blocked.years*10)/10+' năm':
        L.standingOfPerson(ctx,resolved).standing!=='ok'?'bị từ chối':
        school&&L.schoolPair?.(ctx,school,schools)?.level==='khac'?'trường phái tương khắc':
        npc.haoCam<min?'cần đạt '+min+' hảo cảm trước':gain<=0?'hảo cảm đã tối đa':'';
      if(!why)lesson={title,gain};
      pointers=title+(why?' · '+why:' +'+gain+' · '+(S.DEBATE_YEARS??0.5)+' năm');
    }
    return {giftRoom,giftCeiling,pointers,lesson};
  };
  const seats=new Map(Object.entries(run.factionSeats?.[key]||{}).map(([seat,id])=>[id,seat.split('.')[0]]));
  const rows=ids.map(id=>{
    const npc=run.npc[id],favor=npc.haoCam,seat=seats.get(id);
    const rank=seat&&['guardian','vice_leader','elder'].includes(seat)?
      L.rankTitle(ctx,key,seat,npc.gioiTinh||'nam',npc):
      tt.core['admin/view']?.personTag?.(ctx,key,st,id);
    const where=L.npcLocation(ctx,npc);
    const away=where&&where!==run.viTri?'Tại '+L.tenNoi(ctx,run,where):null;
    return {id,name:L.personName(npc),rank:rank||(clan?'Tộc nhân':'Trưởng lão'),favor,votes:favor>=threshold,
      ...socialFor(id,npc),away,...policyFor(id,npc)};
  });
  return {yes,total,needed:Math.floor(total/2)+1,threshold,kind,role,year:run.nam,
    nextCouncil:st.councilNext,selfSect:!!L.isSelfSect(ctx,key),
    crises:L.crisisStats(ctx,key,st).map(k=>label[k]||k),lowStreak:st.lowStreak??0,
    regent:!!st.regent,plot:!!st.plot,deadline:st.plot?.deadline??null,deposit,rows,policies};
}

// Trust is a headcount. Keep amounts and eligibility in the same units as the game.
function qiTrustCost(d,gain) {
  const target=d.given+Math.ceil(gain);
  let cost=Math.ceil(target*d.step-d.spent);
  if(cost>0&&Math.floor((d.spent+cost-1)/d.step)>=target)cost--;
  if(Math.floor((d.spent+cost)/d.step)<target)cost++;
  return cost;
}
function qiVoteProjection(data,amount) {
  const d=data.deposit;
  if(!Number.isSafeInteger(amount)||amount<=0||!(d.step>0))return;
  const gain=Math.max(0,Math.min(d.cap,Math.floor((d.spent+amount)/d.step))-d.given);
  const converts=data.rows.filter(r=>!r.votes&&r.favor+gain>=data.threshold);
  return {gain,converts,yes:data.yes+converts.length};
}
function qiCouncilAttendance(st) {
  const regular=(st.council?.matters||[]).filter(x=>!x.urgent);
  const handled=regular.some(x=>x.chosen!==undefined&&!x.auto);
  return {handled,open:regular.some(x=>x.chosen===undefined),missed:st.absentStreak||0};
}
function qiCouncilReminder(ctx,st,key){
  return safe('tham dự nghị sự',()=>{
    if(st.plot||tt.core.index.isSelfSect?.(ctx,key))return;
    const a=qiCouncilAttendance(st);
    const warning=st.regent?'Đang có người nhiếp chính. Hãy trở về và giải quyết một việc nghị sự.':
      a.open&&!a.handled?'Trước khi bế quan lâu, hãy xử lý một việc nghị sự thường kỳ để khỏi bị tính là vắng mặt.':
      a.missed&&!a.handled?'Số kỳ nghị sự vắng mặt liên tiếp · '+a.missed:null;
    return warning&&tt.React.createElement('div',{className:'qi-prep-state'},warning);
  });
}
function qiTrustRead(key){
  return read((ctx,L)=>{
    const s=ctx.run.admin?.[key];
    if(!s||!['clan','sect'].includes(s.kind))return;
    const d=qiTrustData(ctx,key);
    if(!d||!d.total||d.total!==d.rows.length||d.yes!==d.rows.filter(r=>r.votes).length)return;
    const a=qiCouncilAttendance(s),fund=s.treasury,stats=L.adminBalance||{};
    const economics=safe('thu chi nghị sự',()=>{
      const ledger=L.ledgerOf(ctx,key,s,true);
      const head=ledger.expense.find(e=>e.stipend)?.amount;
      const free=Math.min(L.freeDrawRoom(s),L.withdrawRoom(s));
      const middle=s.kind==='sect'?L.ledgerOf(ctx,key,{...s,policies:{...s.policies,stipend:1}},true).net:undefined;
      return {net:ledger.net,head,free,extra:Number.isFinite(middle)?middle-ledger.net:null};
    });
    const identity=qiTreasuryKey(ctx.run,key,s);
    const stamp=JSON.stringify([identity,key,d.kind,d.role,s.termStart??s.since,s.councilNext,ctx.run.nam,ctx.run.viTri,
      d.deposit.balance,d.deposit.step,d.deposit.spent,d.deposit.given,d.deposit.cap,d.threshold,d.rows.map(x=>[x.id,x.favor])]);
    return {...d,key,identity,stamp,a,economics,fund,plotLimit:stats.PLOT_STREAK??2,missLimit:stats.ABSENT_REGENCY??3};
  });
}
// Open exactly the contact card the game makes available here. A personCard
// lookup by ID alone also resolves travelers, so it is not a proximity test.
function qiVisitPossible(run){
  return live&&run&&!run.ketThuc&&!run.tran&&!run.realmTrip&&run.oNoi&&run.oNoi===run.viTri&&
    (!run.active||run.active.waiting?.kind==='quan_ly')&&!!tt.src['hud/people/NpcCard']?.NpcCard;
}
function qiVoterContacts(key){
  const contacts=new Map(),run=tt.state().run;
  if(!qiVisitPossible(run))return contacts;
  return safe('địa điểm của người bỏ phiếu',()=>{
    const g=tt.game;
    const {voters,sect,near}=read((ctx,L)=>{
      const voters=new Set(L.councilMembers(ctx,key).filter(id=>{
        const n=ctx.run.npc[id];return n?.song&&L.npcLocation(ctx,n)===ctx.run.viTri;
      }));
      const sect=L.ownSect?.(ctx);
      const people=!run.subPlace&&L.peopleAt?.(ctx,run.viTri);
      const near=[...(people?.rows||[]),...(people?.guests||[])].flatMap(x=>
        x.locator?.kind==='npc'&&!x.refusal?[x.locator.id]:[]);
      return {voters,sect,near};
    });
    const add=(id,consorts)=>{if(id&&voters.has(id))contacts.set(id,{id,consorts})};
    if(run.subPlace?.kind==='manor'){
      const manor=g.manorView?.();
      if(manor&&manor.faction===run.subPlace.faction){
        for(const x of manor.members||[])if(!x.self&&!x.refusal)add(x.npcId,run.active?undefined:manor.consorts);
      }
    }else if(!run.subPlace){
      for(const id of near)add(id);
      if(sect&&typeof g.staffView==='function'){
        const staff=g.staffView(sect);
        if(staff&&!staff.destroyed)for(const x of staff.rows||[])if(!x.self)add(x.meetId);
      }
    }
    return contacts;
  },new Map());
}
// The native popup is a React portal. Its anchor stays in the game tree,
// outside the meter button so tapping a command cannot reopen the ledger.
function QiVoterMenu({view,done,child}){
  const R=tt.React,h=R.createElement,Card=tt.src['hud/people/NpcCard']?.NpcCard;
  const [target,setTarget]=R.useState(null);
  const anchor=R.useRef(null),latest=R.useRef(null),pending=R.useRef(false);
  latest.current={view,done};
  function show(back){
    const now=latest.current;
    if(!anchor.current?.isConnected||!live||!now?.view||now.view.key!==view.key)return;
    if(back){
      const r=tt.state().run;
      if(!r||r.ketThuc||r.tran||r.active&&r.active.waiting?.kind!=='quan_ly'||!r.admin?.[view.key]||
         document.querySelector('.hud-man-xac-nhan,dialog[open].qi-popup'))return;
    }
    safe('cửa sổ tín nhiệm',()=>qiTrustOpen(now.view,now.done,visit,back));
  }
  function visit(id,dialog,button){
    if(!dialog.open||pending.current||!anchor.current?.isConnected)return;
    const contact=qiVoterContacts(view.key).get(id);
    if(!contact||!Card||!safe('kiểm tra người bỏ phiếu',()=>tt.game.personCard({kind:'npc',id})?.person?.npcId===id))return false;
    const back={id,offset:button.getBoundingClientRect().top-dialog.getBoundingClientRect().top,scroll:dialog.scrollTop};
    pending.current=true;
    dialog.addEventListener('close',()=>{
      pending.current=false;
      if(!anchor.current?.isConnected)return;
      const fresh=qiVoterContacts(view.key).get(id);
      if(!fresh){show(back);return}
      setTarget({id,loc:{kind:'npc',id},back});
    },{once:true});
    dialog.close();
    return true;
  }
  function leave(e){
    if(!target||pending.current)return;
    pending.current=true;setTarget(null);
    // Explicit close returns to the same person. Story, combat and
    // Connections transitions keep control of the next screen.
    const restore=e?.currentTarget?.classList?.contains('ppl-close')||e?.key==='Escape'||e==='return';
    requestAnimationFrame(()=>{pending.current=false;if(restore)show(target.back)});
  }
  const current=target&&safe('gặp người bỏ phiếu',()=>qiVoterContacts(view.key).get(target.id));
  const visitable=!!current;
  R.useEffect(()=>{
    if(!target)return;
    if(!visitable){leave('return');return}
    const esc=e=>{
      if(e.key!=='Escape'||e.defaultPrevented||e.target?.matches?.('input,textarea')||
        document.querySelector('.hud-man-xac-nhan, .ui-select[aria-expanded=true]')||
        !document.querySelector('.ppl-card-pop')||document.querySelector('.ui-popup:last-of-type:not(.ppl-card-pop)'))return;
      e.preventDefault();e.stopPropagation();leave(e);
    };
    window.addEventListener('keydown',esc,true);
    return ()=>window.removeEventListener('keydown',esc,true);
  },[target,visitable]);
  return h(R.Fragment,null,
    h('button',{type:'button',className:'qi-trust-open',ref:anchor,
      'aria-label':'Tín nhiệm '+view.trust.yes+'/'+view.trust.total+' · Xem người bỏ phiếu và đóng góp',
      'aria-haspopup':'dialog',onClick:()=>show()},child,h('span',{'aria-hidden':true},'›')),
    visitable&&Card&&h(Card,{key:target.id,loc:target.loc,canOpenStory:false,consorts:current.consorts,
      qiTrustKey:view.key,onClose:leave}));
}
// Decorate only contacts opened from Trust. Native action handlers, costs,
// restrictions, gift quantities and action results remain intact.
function qiLabelVoterCard(handle){
  const path='hud/people/NpcCard',R=tt.React;
  if(!handle.patchable('hud/').some(f=>f.path===path&&f.names.includes('NpcCard')))return;
  handle.patch(path,'NpcCard',base=>function(props){
    const tree=base.apply(this,arguments);
    if(!live||!props?.qiTrustKey||!tree)return tree;
    return safe('tình trạng người bỏ phiếu',()=>{
      const result=read((ctx,L)=>{
        const key=props.qiTrustKey,id=props.loc.id,n=ctx.run.npc[id];
        if(!n||!ctx.run.admin?.[key]||!L.councilMembers(ctx,key).includes(id))return;
        const t=L.trust(ctx,key),gap=(tt.core['balance/admin']?.TRUST_AFFINITY??L.adminBalance?.TRUST_AFFINITY??50)-n.haoCam;
        return 'Hảo cảm '+rounded(n.haoCam,3)+' · '+(gap>0?'Thiếu '+rounded(gap,3):'Ủng hộ')+' · Tín nhiệm\u00a0'+t.yes+'/'+t.total;
      });
      function walk(el){
        if(Array.isArray(el))return el.map(walk);
        if(!R.isValidElement(el))return el;
        const {className,children}=el.props;
        if(className==='ppl-card-pop'&&el.props.onClose===props.onClose)
          return R.cloneElement(el,{onClose:()=>props.onClose('return'),children:walk(children)});
        if(className==='ppl-close')return R.cloneElement(el,{},'Trở lại Tín nhiệm');
        if(className==='ppl-card-info'&&result)return R.cloneElement(el,{},children,
          R.createElement('b',{role:'status',className:'qi-v-live'},result));
        if(!children||typeof children!=='object')return el;
        return R.cloneElement(el,{children:walk(children)});
      }
      return walk(tree);
    },tree);
  });
}

function qiTrustOpen(view,done,visit,back){
  const fmt=n=>Math.floor(n).toLocaleString('vi-VN'),signed=n=>(n>0?'+':'')+rounded(n,2);
  const open=qiTrustRead(view.key);
  if(!open||open.kind!==view.kind){qiModal('Tín nhiệm',host=>qiNode(host,'div','qi-v-detail','Dữ liệu nghị sự đã thay đổi. Hãy mở lại màn hình quản lý.'));return}
  qiModal(view.name,(host,dialog)=>{
    dialog.classList.add('qi-vote-pop');
    const node=qiNode,btn=qiButton;
    let tab='Phiếu',receipt='',failed=false,guard=false;
    function paint(data){
      host.replaceChildren();
      if(!data||data.identity!==open.identity||data.kind!==open.kind){
        node(host,'p','qi-v-danger','Hội đồng đã thay đổi. Hãy mở lại mục Tín nhiệm.');return;
      }
      const d=data.deposit,clan=data.kind==='clan',a=data.a;
      const warn=data.plot||data.regent||data.lowStreak>0||data.crises?.length;
      const lead=data.yes-data.needed;
      const count=node(host,'div','qi-v-count');
      const score=node(count,'div','qi-v-score');
      node(score,'b',lead<0?'qi-v-danger':'qi-v-good',data.yes+' / '+data.total);
      node(score,'span','',lead<0?(-lead)+' phiếu còn thiếu để quá bán':lead===0?'Vừa đủ quá bán':lead+' phiếu dư so với mức quá bán');
      node(count,'span','qi-v-year',Number.isFinite(data.nextCouncil)?'Nghị sự năm '+Math.floor(data.nextCouncil):'Nghị sự');
      const bar=node(host,'div','qi-v-bar');bar.setAttribute('aria-hidden','true');
      bar.style.setProperty('--qy',(100*data.yes/data.total)+'%');
      bar.style.setProperty('--qm',(100*data.needed/data.total)+'%');
      const brief=node(host,'div','qi-v-brief');
      node(brief,'span','',data.threshold+' hảo cảm để được ủng hộ');
      node(brief,'span','',data.needed+' phiếu để quá bán');
      if(data.plot)node(host,'div','qi-v-alert','Đang có âm mưu. Hãy về trụ sở đối mặt với các trưởng lão'+(data.deadline?' trước năm '+Math.floor(data.deadline):'')+'. Chỉ tăng tín nhiệm thì không ngăn được âm mưu.');
      else if(!clan&&data.role==='head'&&!data.selfSect&&warn)node(host,'div','qi-v-alert',data.regent?'Đang có người nhiếp chính. Hãy trở về và giải quyết một việc nghị sự.':'Hãy xem nguy cơ mất ngôi trước kỳ nghị sự tới.');
      const tabs=node(host,'div','qi-v-tabs');
      const content=node(host,'div','qi-v-body');
      for(const label of ['Phiếu','Đóng góp',clan?'Thu chi':'Ngôi vị và chi phí']){
        const el=btn(tabs,label,()=>{tab=label;paint(data);dialog.scrollTop=0},'qi-v-tab');
        el.setAttribute('aria-pressed',String(tab===label));
      }
      const detail=(t,k='')=>node(content,'div','qi-v-detail '+k,t);
      const title=t=>node(content,'div','qi-v-heading',t);
      if(tab==='Phiếu'){
        const contacts=qiVoterContacts(data.key);
        const sorted=[...data.rows].sort((a,b)=>a.favor-b.favor||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
        const head=node(content,'div','qi-v-key');
        node(head,'span','',contacts.size?'Chạm tên để tương tác':'Người bỏ phiếu');
        node(head,'span','','H.cảm ↑');
        node(head,'span','','Phiếu');
        node(head,'span','','Chi tiết');
        let focus;
        const list=rows=>{
          for(const x of rows){
            const risk=x.votes&&(x.favor<data.threshold+5||x.favor+x.policy<data.threshold);
            const can=contacts.has(x.id);
            const row=node(content,'div','qi-v-person'+(can?' qi-v-near':''));
            const line=btn(row,'',()=>{
              if(!can){toggle();return}
              if(visit(x.id,dialog,line)===false){
                if(!body.querySelector('.qi-v-danger'))node(body,'div','qi-v-danger','Không thể gặp. Hãy mở lại mục Tín nhiệm để kiểm tra vị trí.');
                if(body.hidden)toggle();
              }
            },'qi-v-primary');
            const who=node(line,'span','qi-v-who');
            node(who,'b','',x.name);
            node(who,'span','',[x.rank,!can?(x.away?'Đi xa':'Không thể gặp'):''].filter(Boolean).join(' · '));
            node(line,'b','qi-v-num',String(rounded(x.favor,4)));
            const state=x.votes?(risk?'Dễ mất':'Ủng hộ'):'Thiếu '+rounded(data.threshold-x.favor,3);
            node(line,'span','qi-v-state '+(risk?'qi-v-amber':x.votes?'qi-v-good':'qi-v-danger'),state);
            line.setAttribute('aria-label',x.name+' · '+x.favor+' hảo cảm · '+state+(can?' · Tương tác':' · Không thể gặp, xem chi tiết'));
            if(can)line.setAttribute('aria-haspopup','dialog');
            if(back?.id===x.id)focus=line;
            const info=btn(row,'',toggle,'qi-v-info');
            node(info,'span').setAttribute('aria-hidden','true');
            info.setAttribute('aria-label','Chi tiết về '+x.name);
            const body=node(row,'div','qi-v-extra');
            body.hidden=true;
            body.id='qi-voter-'+content.childElementCount;
            const toggles=can?[info]:[info,line];
            for(const el of toggles){
              el.setAttribute('aria-expanded','false');
              el.setAttribute('aria-controls',body.id);
            }
            function toggle(){
              body.hidden=!body.hidden;
              for(const el of toggles)el.setAttribute('aria-expanded',String(!body.hidden));
              if(!body.hidden){
                const extra=body.getBoundingClientRect().bottom-dialog.getBoundingClientRect().bottom+8;
                const space=line.getBoundingClientRect().top-dialog.querySelector('.qi-popup-head').getBoundingClientRect().bottom-2;
                if(extra>0&&space>0)dialog.scrollTop+=Math.min(extra,space);
              }
            }
            const tip=t=>node(body,'div','',t);
            if(x.away)tip(x.away);
            if(risk)tip('Giảm '+(Math.floor(x.favor-data.threshold)+1)+' hảo cảm sẽ mất phiếu này.');
            if(x.favor>=100)tip('Hảo cảm đã tối đa.');
            else if(x.giftCeiling&&x.favor>=x.giftCeiling)tip('Hảo cảm nhờ trò chuyện và tặng quà đã đạt giới hạn '+x.giftCeiling+'.');
            else if(Number.isFinite(x.giftRoom))tip('Quà tặng năm nay · tối đa +'+rounded(Math.min(x.giftRoom,100-x.favor),2)+(x.giftCeiling?' · Trò chuyện và tặng quà chỉ tăng đến '+x.giftCeiling+'.':''));
            else if(x.giftCeiling)tip('Trò chuyện và tặng quà chỉ tăng đến '+x.giftCeiling+'.');
            if(x.pointers&&x.favor<100)tip(x.pointers);
            if(Number.isFinite(x.policy))tip('Chính sách cuối kỳ · '+signed(x.policy)+' hảo cảm'+(x.details?' · '+x.details:''));
            if(!x.votes&&d.cap>d.given&&!d.block&&data.role==='head'){
              const need=data.threshold-x.favor,n=d.cap-d.given;
              const gift=Math.min(need,x.giftRoom||0);
              const rest=need-gift-(x.lesson?.gain||0);
              if(need<=n)tip('Bỏ vào kho '+qiTrustCost(d,need)+' linh thạch sẽ giành được phiếu này.');
              else if(can&&x.lesson&&rest<=n){
                const steps=[];
                if(gift)steps.push('Tặng quà +'+rounded(gift,2));
                if(need>gift)steps.push(x.lesson.title+' +'+x.lesson.gain);
                if(rest>0)steps.push('Bỏ vào kho '+qiTrustCost(d,rest)+' linh thạch');
                tip('Gợi ý · '+steps.join(' → ')+'. Kiểm tra lại sau khi thời gian trôi qua.');
              }else tip('Dù đóng góp tối đa vẫn còn thiếu '+rounded(need-n,2)+' hảo cảm.');
            }
          }
        };
        list(sorted);
        detail('Người đi xa vẫn bỏ phiếu. Chạm ⓘ để xem vị trí, giới hạn hảo cảm và ảnh hưởng của chính sách.');
        if(back){
          const pos=back;back=null;
          requestAnimationFrame(()=>{
            if(!dialog.open||!focus?.isConnected)return;
            dialog.scrollTop=pos.scroll;
            const visible=dialog.getBoundingClientRect(),row=focus.getBoundingClientRect();
            const top=dialog.querySelector('.qi-popup-head').getBoundingClientRect().bottom;
            if(row.top<top||row.bottom>visible.bottom-5)
              dialog.scrollTop+=row.top-Math.max(top+2,Math.min(visible.top+pos.offset,visible.bottom-row.height-6));
            focus.focus({preventScroll:true});
            focus.classList.add('qi-v-return');
            focus.addEventListener('blur',()=>focus.classList.remove('qi-v-return'),{once:true});
          });
        }
      }else if(tab==='Đóng góp'){
        if(receipt){const alert=node(content,'div',failed?'qi-v-alert':'qi-v-receipt',receipt);alert.setAttribute('role','status')}
        title(clan?'Kho nhà':'Kho tông');
        const row=node(content,'div','qi-v-brief');
        node(row,'span','',fmt(d.balance)+' linh thạch đang có');
        node(row,'span','','Đã dùng · '+d.given+'/'+d.cap);
        if(d.block||data.role!=='head'||!data.identity||typeof tt.game.adminDeposit!=='function'){
          detail(d.block||'Không thể bỏ linh thạch vào kho tại đây.','qi-v-danger');return;
        }
        if(d.given>=d.cap){detail('Kỳ này đã nhận đủ hảo cảm từ việc đóng góp. Hãy kiểm tra lại sau kỳ nghị sự tới.');return}
        if(!(d.step>0&&Number.isSafeInteger(d.cost)&&d.cost>0)){detail('Hãy kiểm tra khoản đóng góp này trong mục Kho của game.');return}
        const opts=[];
        for(let g=d.given+1;g<=d.cap;g++){
          const cost=qiTrustCost(d,g-d.given);
          const q=qiVoteProjection(data,cost);
          if(q&&q.gain===g-d.given)opts.push({...q,cost});
        }
        if(!opts.length){detail('Vào Kho để xem lại khoản đóng góp này.');return}
        detail('Chọn mức tăng hảo cảm cho tất cả người bỏ phiếu. Số bên dưới là lượng linh thạch cần bỏ vào kho. Hảo cảm tối đa là 100.');
        const choices=node(content,'div','qi-v-choices');
        const quote=node(content,'div','qi-v-quote');quote.setAttribute('aria-live','polite');
        const controls=node(content,'div','qi-v-ctls');
        function choose(o){
          const disabled=o.cost>d.balance;
          choices.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(opts[i]===o)));
          quote.replaceChildren();controls.replaceChildren();
          node(quote,'b','','Tín nhiệm '+data.yes+'/'+data.total+' → '+o.yes+'/'+data.total);
          node(quote,'div',o.converts.length?'qi-v-good':'qi-v-amber',o.converts.length?'Thêm người ủng hộ · '+o.converts.map(x=>x.name).join(', '):'Mức này không thêm phiếu.');
          node(quote,'div','',disabled?'Còn thiếu '+fmt(o.cost-d.balance)+' linh thạch.':'Túi đồ sau khi góp · '+fmt(d.balance-o.cost));
          const deposit=btn(controls,'Đóng góp '+fmt(o.cost)+' linh thạch',()=>{
            if(disabled||guard)return;
            controls.replaceChildren();
            btn(controls,'Hủy',()=>choose(o),'qi-v-cancel');
            btn(controls,'Xác nhận '+fmt(o.cost)+' linh thạch',()=>{
              if(guard)return;
              guard=true;
              try{
                const current=qiTrustRead(data.key);
                if(!current||current.stamp!==data.stamp||current.deposit.block||current.deposit.balance<o.cost||
                    qiVoteProjection(current,o.cost)?.gain!==o.gain){
                  failed=true;receipt='Dữ liệu đã thay đổi. Hãy kiểm tra số mới trước khi đóng góp.';paint(current);return
                }
                tt.game.adminDeposit(o.cost,clan);
                const after=qiTrustRead(data.key);
                failed=!(after&&after.identity===current.identity&&after.deposit.balance===d.balance-o.cost&&
                  after.deposit.spent===d.spent+o.cost&&after.deposit.given===d.given+o.gain);
                receipt=failed?'Không xác minh được khoản đóng góp. Hãy kiểm tra kho trước khi thử lại.':
                  'Đã góp '+fmt(o.cost)+' linh thạch · +'+o.gain+' hảo cảm · Tín nhiệm '+after.yes+'/'+after.total;
                if(!failed)done?.();
                paint(after);
              }catch(e){content.replaceChildren();detail('Hãy kiểm tra kho trước khi thử lại.','qi-v-danger')}
              finally{guard=false}
            },'qi-v-pay');
          },'qi-v-pay');
          deposit.disabled=disabled;
        }
        for(const o of opts){
          const b=btn(choices,'+'+o.gain,()=>choose(o),'qi-v-choice');
          b.setAttribute('aria-label','+'+o.gain+' hảo cảm với '+o.cost+' linh thạch');
          node(b,'span','',fmt(o.cost));
        }
        const fits=opts.filter(o=>o.cost<=d.balance);
        choose(fits.find(o=>o.yes>=data.needed&&o.yes>data.yes)||fits.find(o=>o.yes>data.yes)||fits.at(-1)||opts[0]);
        detail('Mỗi mức ghi số linh thạch tối thiểu cần góp trong kỳ này. Khi đã đạt giới hạn, góp thêm sẽ không tăng hảo cảm.');
      }else{
        title(clan?'Ngôi Gia Chủ':'Giữ ngôi');
        if(data.role!=='head')detail('Ngươi đang là Lão Tổ. Chỉ người đứng đầu mới có thể bị hợp mưu phế truất.');
        else if(clan||data.selfSect)detail((clan?'Gia tộc':'Tông môn do ngươi sáng lập')+' không bị các trưởng lão hợp mưu phế truất.');
        else{
          detail('Các trưởng lão chỉ có thể hợp mưu khi ngươi không được quá bán ủng hộ và có '+data.plotLimit+' kỳ nghị sự liên tiếp gặp khủng hoảng hoặc có người nhiếp chính. Phiếu hòa cũng bị tính là mất đa số.');
          detail('Số kỳ liên tiếp · '+data.lowStreak+'/'+data.plotLimit+'   ·   '+(data.crises?.length?'Khủng hoảng về '+data.crises.join(', '):'Hiện không có khủng hoảng'));
          detail((a.handled?'Ngươi đã xử lý một việc thường kỳ.':a.open?'Hãy xử lý một việc thường kỳ trong kỳ này.':'Không còn việc thường kỳ chờ xử lý.')+' Sau '+data.missLimit+' kỳ nghị sự vắng mặt, người khác có thể nhiếp chính. Số kỳ vắng liên tiếp · '+a.missed+'.');
        }
        title('Linh thạch');
        const e=data.economics;
        const pair=(label,val)=>{const line=node(content,'div','qi-v-pair');node(line,'span','',label);node(line,'b','',val)};
        pair('Trong kho',fmt(data.fund));
        if(e){
          if(Number.isFinite(e.net))pair('Ước tính thu ròng mỗi năm',signed(Math.round(e.net)));
          if(data.role==='head'&&Number.isFinite(e.head))pair('Bổng lộc năm nếu kho đủ',fmt(e.head));
          if(data.role==='head'&&Number.isFinite(e.free))pair('Còn được rút không bị phạt',fmt(Math.max(0,e.free)));
          if(e.extra!=null&&Math.abs(e.extra)>.01)detail('Mức bổng hiện tại '+(e.extra>0?'tốn thêm ':'tiết kiệm ')+rounded(Math.abs(e.extra),1)+' linh thạch mỗi năm so với mức vừa.');
        }
        detail('Phiếu dư giúp giữ đa số khi người ủng hộ rời đi hoặc giảm hảo cảm. Bổng lộc không tăng theo số phiếu.');
        title('Ảnh hưởng của chính sách cuối kỳ');
        for(const p of data.policies||[])detail(p);
        detail('Chạm nút thông tin cạnh người bỏ phiếu để xem mức thay đổi riêng. Sự kiện, phần thưởng và thay đổi nhân sự có thể ảnh hưởng đến kết quả.');
      }
    }
    paint(open);
  });
}
function qiSetupTrust(handle){
  const path='hud/screens/admin/AdminScreen',R=tt.React;
  if(!handle.patchable('hud/').some(p=>p.path===path&&p.names.includes('AdminHead')))return;
  safe('nhãn người bỏ phiếu',()=>qiLabelVoterCard(handle));
  handle.patch(path,'AdminHead',base=>function(props){
    const tree=base.apply(this,arguments),v=props.view;
    if(!live||!v?.trust?.total||!['sect','clan'].includes(v.kind))return tree;
    return safe('thanh tín nhiệm',()=>{
      const children=tree.props.children;if(!Array.isArray(children))return tree;
      return R.cloneElement(tree,{children:children.map(row=>{
        if(row?.props?.className!=='ql-dong-dau'||!Array.isArray(row.props.children))return row;
        return R.cloneElement(row,{children:row.props.children.map(el=>{
          const child=el?.props?.children;
          if(!child?.props?.className?.split?.(' ').includes('ql-tin'))return el;
          return R.createElement(QiVoterMenu,{key:'qi-council-open:'+v.key,view:v,done:props.onDone,child});
        })});
      })});
    },tree);
  });
}

// Trust follows the actual council, not the list of people qualified for a job.
// Match the game's IDs, never names. Only decorate the original controls.
function qiSetupTrustBadges(handle){
  const R=tt.React,h=R.createElement,L=tt.core.index,hooks=handle.patchable('hud/');
  const staff=new WeakMap(),people=new WeakMap(),matters=new WeakMap(),views=new WeakMap();
  function patch(screen,name,decorate){
    const path='hud/screens/'+screen;
    if(!hooks.some(file=>file.path===path&&file.names?.includes(name)))return;
    handle.patch(path,name,base=>function(props){
      const tree=base.apply(this,arguments);
      return live&&tree?safe('tín nhiệm '+name,()=>decorate(tree,props),tree):tree;
    });
  }
  // Check the live count against both the threshold and the displayed view.
  // Omit projections on unknown rules, incomplete rosters or stale snapshots.
  function tally(ctx,key,shown){
    const threshold=L.adminBalance?.TRUST_AFFINITY;
    const st=ctx.run.admin?.[key];
    if(!Number.isFinite(threshold)||!['sect','clan'].includes(st?.kind))return;
    const vote=L.trust(ctx,key),favor=new Map();
    if(!vote?.total||shown&&(shown.total!==vote.total||shown.yes!==vote.yes))return;
    let yes=0;
    for(const id of L.councilMembers(ctx,key)){
      const n=ctx.run.npc[id]?.haoCam;
      if(!Number.isFinite(n)||favor.has(id))return;
      favor.set(id,n);
      if(n>=threshold)yes++;
    }
    if(yes!==vote.yes||favor.size!==vote.total)return;
    return {threshold,favor,yes,total:vote.total};
  }
  function forView(view){
    if(!view?.key||!view.trust?.total)return;
    if(!views.has(view))views.set(view,read(ctx=>tally(ctx,view.key,view.trust)));
    return views.get(view);
  }
  function label(text,tone,style={}){
    const color=tone>0?'var(--ad-xanh,#26734c)':tone<0?'var(--chu-do,#8c321e)':'var(--muc-nhat,#655b48)';
    return h('span',{className:'qi-voter',key:'qi-voter',style:{
      display:'block',maxWidth:'100%',boxSizing:'border-box',whiteSpace:'normal',
      overflowWrap:'anywhere',fontSize:'.79rem',lineHeight:1.35,fontWeight:600,
      marginTop:3,color,...style}},text);
  }
  function marker(data,id){
    if(!data.favor.has(id))return label('Không thuộc hội đồng',0);
    const gap=data.threshold-data.favor.get(id);
    if(gap<=0)return label('Tín nhiệm · Ủng hộ ('+rounded(data.favor.get(id),1)+')',1);
    // Never round a fractional shortfall down to zero.
    return label('Tín nhiệm · Cần +'+Math.ceil(gap)+' nữa',-1);
  }
  // Only the player's own sect exposes a player row. Verify the actual seat
  // before attaching a badge, even when another sect has the same seat names.
  patch('ManNhanSu','OrgChart',(tree,{view})=>{
    if(!view?.player||view.destroyed||!view.rows?.length)return tree;
    read(ctx=>{
      const waiting=ctx.run.active?.waiting,key=L.ownSect(ctx);
      if(!key||waiting?.kind!=='nhan_su'||L.canonKey(ctx,waiting.data.slot)!==key)return;
      const data=tally(ctx,key);
      if(!data)return;
      for(const row of view.rows){
        if(row.self||!row.seat)continue;
        const id=L.seatHolder(ctx,key,row.seat);
        if(row.npcId&&row.npcId!==id||row.meetId&&row.meetId!==id)continue;
        if(id||row.meetSeat)staff.set(row,marker(data,id));
      }
    });
    return tree;
  });
  patch('ManNhanSu','StaffCard',(tree,{row})=>{
    const badge=staff.get(row),parts=tree.props.children;
    return badge&&Array.isArray(parts)?R.cloneElement(tree,{},...parts,badge):tree;
  });
  // Use object identity as well as NPC IDs. A player can govern a clan and
  // a sect at the same time, and the same NPC can have different roles.
  patch('admin/AdminPeople','AdminPeople',(tree,{view})=>{
    const data=forView(view);
    if(!data)return tree;
    const groups=[...(view.offices||[]).map(o=>o.options),view.sectHeir?.options,
      view.expel,view.clan?.kids,view.ancestor?.heirOptions,view.ancestor?.deposeChoices];
    for(const group of groups)for(const person of group||[]){
      if(person?.id)people.set(person,data);
    }
    return tree;
  });
  patch('admin/AdminPeople','PersonLine',(tree,{p})=>{
    const data=people.get(p);
    return data?R.cloneElement(tree,{},tree.props.children,marker(data,p.id)):tree;
  });
  // Use the game's reported For / Against lists. Other effects, including
  // petitions, event outcomes and term-end policies, are separate from votes.
  patch('admin/AdminCouncil','AdminCouncil',(tree,{view})=>{
    const data=forView(view);
    if(data)for(const m of view.council?.matters||[])matters.set(m,data);
    return tree;
  });
  function projection(choice,data){
    const {votes,affinityFor,affinityAgainst}=choice;
    if(!Array.isArray(votes?.for)||!Array.isArray(votes?.against)||
       !Number.isFinite(affinityFor)||!Number.isFinite(affinityAgainst))return;
    const {threshold,favor,yes,total}=data,seen=new Set();
    let gained=0,lost=0;
    for(const [group,delta] of [[votes.for,affinityFor],[votes.against,affinityAgainst]]){
      for(const id of group){
        if(!favor.has(id)||seen.has(id))return;
        seen.add(id);
        const before=favor.get(id),after=Math.max(-100,Math.min(100,before+delta));
        if(before<threshold&&after>=threshold)gained++;
        if(before>=threshold&&after<threshold)lost++;
      }
    }
    if(!gained&&!lost)return;
    const after=yes+gained-lost,majority=yes*2>total,next=after*2>total;
    const parts=['Tín nhiệm theo phiếu',yes+'/'+total+' → '+after+'/'+total];
    if(gained&&lost)parts.push(gained+' phiếu thêm, '+lost+' phiếu mất');
    if(majority!==next)parts.push(next?'Đã quá bán':'Mất đa số');
    return label(parts.join(' · '),after-yes,{borderInlineStart:'2px solid currentColor',paddingInlineStart:6});
  }
  patch('admin/AdminCouncil','OpenMatter',(tree,{m})=>{
    const data=matters.get(m),parts=tree.props.children;
    if(!data||m.urgent||m.pending||m.block||!Array.isArray(parts))return tree;
    const choices=new Map(m.choices.map(c=>[String(c.index),c]));
    function decorate(el){
      if(Array.isArray(el))return el.map(decorate);
      if(el?.type!=='button'||el.props.className!=='ql-lc'||el.props.disabled||el.key==null)return el;
      const choice=choices.get(String(el.key));
      const note=choice&&!choice.block&&projection(choice,data);
      return note?R.cloneElement(el,{},el.props.children,note):el;
    }
    return R.cloneElement(tree,{children:decorate(parts)});
  });
}

// A mansion transfer moves one physical store at a time. The linked total
// already includes the destination and must never be used as the source.
function qiSetupManorTransfer(handle){
  const path='hud/screens/ManDongPhu',L=tt.core.index,R=tt.React,h=R.createElement;
  if(!handle.patchable(path).some(x=>x.path===path&&x.names?.includes('StorageModal'))||
    !['clanAdmin','dongPhuTai','khoSucChua','storageHasRoom','isItemLocked','matchItemFilter',
      'vatSeMat','depositToStorage'].every(k=>typeof L[k]==='function'))return;
  const stale='Kho đã thay đổi. Hãy kiểm tra các chồng vật phẩm và thử lại.';
  function view(ctx,from){
    const r=ctx.run,slot=r?.viTri,wait=r?.active?.waiting,nv=r?.nhanVat;
    if(!live||!nv||r.ketThuc||r.tran||r.dev?.infinite||wait?.kind!=='kho_do'||wait.data?.store==='sect')return;
    const clan=L.clanAdmin(ctx),st=clan?.st;
    if(st?.kind!=='clan'||!['head','ancestor'].includes(st.role))return;
    if(!st.seatCave?.kho||!st.seatSlot)return {block:'Hãy mở kho phủ đệ của gia tộc trước.'};
    const group=qiStorageGroup(ctx),dest=group?.find(d=>d.slot===st.seatSlot&&d.dp===st.seatCave);
    if(!dest)return slot===st.seatSlot?undefined:{block:'Chưa liên kết với phủ đệ. Hãy kiểm tra truyền tống trận ở cả hai động phủ, phạm vi, tình trạng vây hãm và phong ấn.'};
    const sources=group.filter(d=>d!==dest).map(d=>({...d,
      label:(d.slot===slot?'Tại đây · ':'')+d.name}));
    sources.push({slot:'pouch',label:'Túi đồ'});
    const src=sources.find(d=>d.slot===from)??sources[0],pouch=src.slot==='pouch';
    const stock=pouch?nv.tuiDo:src.dp.kho,target=dest.dp.kho,cap=L.khoSucChua(dest.dp);
    if(stock===target||!Number.isSafeInteger(cap)||cap<1)return;
    const used=Object.keys(target).length,free=Math.max(0,cap-used);
    const key=JSON.stringify([qiStorageKey(r,group),clan.key,src.slot,cap,used]);
    const entries=[];
    for(const [id,raw] of Object.entries(stock)){
      const item=ctx.content.items.get(id),there=target[id]??0;
      if(!item||!Number.isSafeInteger(raw)||raw<=0)continue;
      const count=pouch?qiPouchLoose(ctx,id):raw;
      if(!Number.isSafeInteger(count)||count<1)continue;
      // Direct transfers leave seeds in storage. Keep the separate pouch
      // safeguards for equipped flames and saved meridian layouts.
      const retain=pouch?Number(qiReserveForSale(nv,id)||nv.fire?.id===id):0;
      const note='Giữ lại trong túi đồ';
      let maxQty=count-retain;
      const locked=L.isItemLocked(nv,id);
      let lockedReason=locked?'Vật phẩm đã khóa':maxQty<1?note:
        !L.storageHasRoom(target,cap,id)?'Phủ đệ đã đầy. Chỉ có thể gộp vào chồng sẵn có.':
        !Number.isSafeInteger(there)||there<0||!Number.isSafeInteger(there+maxQty)?'Số lượng không hợp lệ':undefined;
      if(pouch&&!lockedReason&&L.vatSeMat(nv,ctx.content,id,maxQty)?.ids?.length){
        // A spare copy may be safe even when the last container is not.
        maxQty--;
        if(!maxQty||L.vatSeMat(nv,ctx.content,id,maxQty)?.ids?.length)lockedReason='Hãy lấy hết đồ bên trong ra trước.';
      }
      const notes=['Phủ đệ ×'+there];
      if(count>maxQty&&maxQty>0)notes.push(maxQty+' có thể chuyển · '+(retain?note:'Đang dùng vật chứa'));
      entries.push({key:id,item,raw,count,there,maxQty,locked,lockedReason,notes});
    }
    return {key,src,dest,sources,pouch,stock,target,used,cap,free,entries};
  }
  const row=(e,qty)=>[e.key,e.raw,e.there,e.maxQty,qty];
  function move(ctx,q){
    const v=view(ctx,q.from);
    if(!v||v.block||v.key!==q.key||!q.rows?.length||v.pouch&&q.rows.length!==1)return stale;
    // Recheck the route, ownership, locks, equipment and both quantities
    // against the live draft after the confirmation, before changing anything.
    const byId=new Map(v.entries.map(e=>[e.key,e]));
    let slots=v.free;
    for(const [id,raw,there,max,qty] of q.rows){
      const e=byId.get(id);
      if(!e||e.lockedReason||e.raw!==raw||e.there!==there||e.maxQty!==max||
        !Number.isSafeInteger(qty)||qty<1||qty>max||(!there&&--slots<0))return stale;
      byId.delete(id);
    }
    if(v.pouch){
      const [id,,,,qty]=q.rows[0];
      if(L.vatSeMat(ctx.run.nhanVat,ctx.content,id,qty)?.ids?.length)return 'Hãy lấy hết đồ bên trong ra trước.';
      return L.depositToStorage(ctx,v.target,v.cap,id,qty)||'';
    }
    // Direct store-to-store transfers never enter the pouch, trigger gain
    // hooks, consume bag slots, alter a treasury or touch reserve settings.
    for(const [id,raw,there,,qty] of q.rows){
      v.target[id]=there+qty;
      if(qty===raw)delete v.stock[id];else v.stock[id]=raw-qty;
    }
    return '';
  }
  let result;
  handle.addAction('to_mansion',(ctx,q)=>{
    if(live&&!ctx.readOnly&&Array.isArray(q?.rows)&&q.rows.every(a=>Array.isArray(a)&&a.length===5))
      result=move(ctx,q);
    return 'khong_tick';
  });
  handle.patch(path,'StorageModal',original=>function(props){
    const base=original.apply(this,arguments),ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [from,source]=R.useState(''),[tab,choose]=R.useState(''),[msg,report]=R.useState('');
    const busy=R.useRef(false);
    if(!ready||!base?.props?.tabs||!props?.store||!props.run)return base;
    return safe('thẻ phủ đệ',()=>{
      const ctx={...tt.game.env,run:props.run,content:tt.content};
      if(L.dongPhuTai(ctx,props.run.viTri)?.kho!==props.store)return base;
      const v=view(ctx,from);
      if(!v)return base;
      const active=tab==='mansion',key='qi-mansion-'+(v.src?.slot??'offline');
      const transfer={key,label:'→ Phủ đệ',entries:[],actionLabel:'Chuyển',quickAction:false,
        defaultSort:'kind',maxLabel:'Tối đa',empty:'Không có gì để chuyển.'};
      async function send(rows,summary){
        if(busy.current||!rows.length)return;
        busy.current=true;
        try{
          if(summary&&!await handle.ui.confirm({title:'Chuyển về phủ đệ?',text:summary,ok:'Chuyển'}))return;
          result=undefined;
          const q={from:v.src.slot,key:v.key,rows};
          tt.game.modAction(ID,'to_mansion',q);
          if(result){report(result);return}
          const now=tt.state().run,read={...tt.game.env,run:now,content:tt.content};
          const target=L.dongPhuTai(read,v.dest.slot)?.kho;
          const origin=v.pouch?now.nhanVat.tuiDo:L.dongPhuTai(read,q.from)?.kho;
          if(result!==''||!target||!origin||!rows.every(([id,raw,there,,n])=>
            target[id]===there+n&&(origin[id]??0)===raw-n)){
            report('Hãy kiểm tra cả hai kho trước khi thử lại.');return;
          }
          report('Đã chuyển '+rows.reduce((n,a)=>n+a[4],0)+' vật phẩm về phủ đệ.');
        }catch{report('Chưa xác nhận được việc chuyển đồ. Hãy kiểm tra cả hai kho.')}
        finally{busy.current=false}
      }
      if(v.block)transfer.custom=h('div',{className:'qi-mansion hud-phu'},v.block);
      else{
        const {src,dest,sources,entries,pouch,used,cap,free}=v;
        transfer.entries=entries;
        transfer.header=h('div',{className:'qi-mansion',style:{lineHeight:1.4,overflowWrap:'anywhere'}},
          h('label',{style:{display:'flex',gap:6,alignItems:'center'}},'Từ',
            h('select',{value:src.slot,'aria-label':'Nguồn chuyển đồ',style:{flex:1,minWidth:0,width:0,
              font:'inherit',minHeight:34,color:'inherit',background:'var(--giay)',border:'1px solid var(--vien-hud)'},
              onChange:e=>{source(e.target.value);report('')}},
              ...sources.map(d=>h('option',{key:d.slot,value:d.slot},d.label)))),
          h('div',{style:{color:'var(--ngoc-luc)',marginTop:3}},'→ ',dest.name,' · ',used,' / ',cap,' ô',
            !free?' · Chỉ gộp chồng':''),
          msg&&h('div',{role:'status'},msg));
        transfer.onAction=(e,qty)=>send([row(e,qty)]);
        if(!pouch&&handle.ui?.confirm)transfer.footerStart=(filter,subset)=>{
          const visible=entries.filter(e=>(!subset||subset.has(e.key))&&L.matchItemFilter(e.item,filter));
          const allowed=visible.filter(e=>!e.lockedReason);
          // Avoid choosing which new stacks get the last few slots by
          // accident. The player can narrow the filter or send one at a time.
          const merge=allowed.filter(e=>!e.there).length>free;
          const picks=merge?allowed.filter(e=>e.there):allowed;
          const n=picks.reduce((x,e)=>x+e.maxQty,0),left=visible.length-picks.length;
          const summary=n+' vật phẩm trong '+picks.length+' chồng từ '+src.name+' đến '+dest.name+
            '. Vật phẩm đã khóa vẫn ở đây.'+(left?' Bỏ qua '+left+' chồng.':'')+
            (merge?' Chỉ có thể gộp vào chồng cùng loại. Hãy lọc hoặc chọn từng món cho các ô còn lại.':'');
          return h('button',{type:'button',className:'nut-nho qi-mansion-bulk',disabled:!picks.length,
            style:{minHeight:36},onClick:()=>send(picks.map(e=>row(e,e.maxQty)),summary)},
            merge&&!picks.length?'Chọn ít hơn':merge?'Gộp chồng':'Gửi mục đang hiện');
        };
      }
      const p=base.props;
      return R.cloneElement(base,{tabs:[...p.tabs,transfer],tab:active?key:tab||p.tab,
        onTabChange:id=>{choose(id===key?'mansion':id);report('');p.onTabChange?.(id)},
        ...(active?{notice:null,headerActions:null,intro:null}:{})});
    },base);
  });
}

// Personnel is a location activity. Mirror the game's direct-open path only
// on entry, leaving resumed encounters, staff contacts and Done to the game.
function qiSetupRosterShortcut(handle) {
  const path='core/encounter/director',id='ev.nhan_su_tong_mon',L=tt.core.index;
  if(!qiSectHooks(handle,[[path,'chooseActivity']])||
    !['choose','currentChoices','hasStaffUi','sectInfo'].every(k=>typeof L[k]==='function'))return;
  // Match both authored and live choices, in any language. A requirement,
  // price, confirmation, extra effect or third choice keeps the full menu.
  function plain(choices){
    if(!Array.isArray(choices)||choices.length!==2||!choices.every(c=>
      typeof c?.text==='string'&&Array.isArray(c.effects)&&
      Object.keys(c).every(k=>k==='text'||k==='effects')))return false;
    const [open,leave]=choices,action=open.effects[0];
    return !leave.effects.length&&open.effects.length===1&&
      action?.mo_nhan_su===true&&Object.keys(action).length===1;
  }
  function eligible(ctx){
    const r=ctx.run,a=r.active;
    if(a?.id!==id||!a.taiNoi||a.slot!==r.viTri||a.slot!==r.oNoi||
       (ctx.noi!=null&&ctx.noi!==a.slot)||a.scene||a.rival||a.done||a.waiting||
       a.pending||a.transcript?.length||r.tran||r.ketThuc||r.thongBao||!L.hasStaffUi())return false;
    const def=ctx.content.encounters.get(id);
    return def?.id===id&&def.kind==='tong_mon'&&def.tien_ich===true&&!def.mo_thang&&
      !def.scenes&&plain(def.choices)&&L.sectInfo(ctx,a.slot)&&plain(L.currentChoices(ctx,def,a));
  }
  handle.patch(path,'chooseActivity',original=>function(ctx,activity){
    if(activity!==id||!live||ctx?.readOnly||!ctx?.run||ctx.run.active)
      return original.apply(this,arguments);
    const result=original.apply(this,arguments);
    if(safe('điều kiện mở nhân sự',()=>eligible(ctx),false))L.choose(ctx,0);
    return result;
  });
}

// The game shares one speed between animation playback and the Auto timer.
// Keep the native preference at 5 when an extra speed is selected so older
// versions still have a valid speed. Leave both combat engines untouched.
function setupBattleSpeed(handle) {
  const fx='hud/fx/CombatFx',auto='hud/screens/combat/CombatAutomation';
  const hooks=handle.patchable('hud/');
  const has=(path,name)=>hooks.some(f=>f.path===path&&f.names?.includes(name));
  if(!has(fx,'useCombatPlayback')||!has(auto,'CombatAutomation')||
     typeof tt.React?.useSyncExternalStore!=='function')
    throw Error('Bản game này dùng các tốc độ chiến đấu mặc định.');
  const key=ID+'.combatSpeed.1';
  const extras=[10,20,40,80],modes=[1,2,3,5,...extras],listeners=new Set();
  const title='Tốc độ chiến đấu · ×'+modes.join(' / ×')+' · lưu cho các trận sau';
  const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)};
  const saved=safe('thiết lập chiến đấu',()=>localStorage.getItem(key));
  let extra=extras.find(n=>String(n)===saved)??5,ready=false;
  const snapshot=()=>extra;
  function choose(value) {
    if(value===extra)return;
    extra=value;
    safe('lưu tốc độ chiến đấu',()=>{
      if(value===5)localStorage.removeItem(key);
      else localStorage.setItem(key,String(value));
    });
    for(const redraw of listeners)redraw();
  }
  const regular=b=>ready&&b&&!b.pvp&&!b.spectate;
  function useSpeed(battle,base) {
    const value=tt.React.useSyncExternalStore(subscribe,snapshot,snapshot);
    return regular(battle)&&base===5?value:base;
  }
  handle.patch(fx,'useCombatPlayback',original=>function(battle,base,...rest){
    return original.call(this,battle,useSpeed(battle,base),...rest);
  });
  handle.patch(auto,'CombatAutomation',original=>function(props,...rest){
    const {s,speed:base,onSpeedChange}=props, speed=useSpeed(s,base);
    const tree=original.call(this,speed===base?props:{...props,speed},...rest);
    if(!regular(s)||!tree||typeof onSpeedChange!=='function'||!modes.includes(base))return tree;
    return safe('nút tốc độ chiến đấu',()=>{
      const R=tt.React,rows=tree.props.children;
      if(!Array.isArray(rows))return tree;
      const bar=rows.find(el=>el?.props?.className==='combat-automation-nut');
      const buttons=bar?.props?.children,btn=buttons?.[0];
      if(!Array.isArray(buttons)||btn?.type!=='button'||btn.props.children?.[0]!=='×')return tree;
      const next=modes[(modes.indexOf(speed)+1)%modes.length];
      const button=R.cloneElement(btn,{
        'aria-label':'Tốc độ chiến đấu ×'+speed+'. Chuyển sang ×'+next,
        title,
        onClick:()=>{
          if(next>5){choose(next);return}
          choose(5);
          onSpeedChange(next);
        }
      });
      const updated=R.cloneElement(bar,{},button,...buttons.slice(1));
      return R.cloneElement(tree,{},...rows.map(el=>el===bar?updated:el));
    },tree);
  });
  ready=true;
  handle.log?.('Tốc độ chiến đấu bổ sung · ×'+extras.join(' / ×'));
}
// 0.3.6 keeps old names callable, but patchable() lists only the new
// names. Translate discovery locally. The engine still resolves every
// patch and the usual checks still reject a missing hook.
function qiBootHandle(handle){
  const list=handle.patchable();
  if(!list.some(f=>f.path==='hud/screens/SeclusionScreen'))return handle;
  const renames=new Map([
    ['core/progress/seclusion',['core/progress/be_quan',{
      prepareSeclusion:'chuanBiBeQuan',enterSeclusionSteps:'nhapDinhSteps',sitStill:'ngoiDinh'}]],
    ['core/progress/cave_dwelling',['core/progress/dong_phu',{
      takeFromStorage:'layKho',sowSpiritField:'gieoLinhDien'}]],
    ['hud/screens/SeclusionScreen',['hud/screens/ManBeQuan',{SeclusionFrame:'KhungBeQuan'}]],
    ['hud/screens/BreakthroughScreen',['hud/screens/ManDotPha',{BreakthroughFrame:'KhungDotPha'}]],
    ['hud/screens/CaveDwellingScreen',['hud/screens/ManDongPhu',{ArrayEye:'TranNhan'}]],
    ['hud/screens/PersonnelScreen',['hud/screens/ManNhanSu',{}]],
    ['hud/screens/CraftScreen',['hud/screens/ManLuyenChe',{
      CraftFrame:'KhungLuyenChe',SideMaterialRow:'PhuLieuRow'}]],
    ['hud/screens/character/ItemInfo',[null,{ItemDetails:'ThongTinVat',ItemFrame:'KhungVat'}]],
    ['hud/screens/character/CharacterPanel',[null,{CharacterSheet:'BangNhanVat'}]],
    ['hud/ui/Item',[null,{gradeClass:'phamClass'}]]
  ]);
  const rows=list.filter(f=>/^(core|hud)\//.test(f.path)).map(f=>{
    const entry=renames.get(f.path);
    if(!entry)return f;
    const [path,names]=entry;
    return {...f,path:path||f.path,names:f.names.map(k=>Object.hasOwn(names,k)?names[k]:k)};
  });
  return Object.create(handle,{patchable:{value:(prefix='')=>rows.filter(f=>f.path.startsWith(prefix))}});
}

(window.tuTienMods = window.tuTienMods || []).push({
  id:ID, name:'Quiet Insight · Tiếng Việt', version:'1.8.5', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    handle=safe('tên hàm của game',()=>qiBootHandle(handle),handle);
    setupItems(handle);
    safe('chọn vật phẩm ở Quỷ thị',()=>qiGhostMarket(handle));
    safe('cảnh giới dùng đan',()=>setupPillRealms(handle));
    safe('nhắc nhở bình cảnh',()=>qiSetupPillWarning(handle));
    safe('chuẩn bị bế quan',()=>qiSetupRetreat(handle));
    safe('tên bộ kinh mạch',()=>qiSetupSetNames(handle));
    safe('so sánh khi đột phá',()=>qiSetupBreakthroughSets(handle));
    safe('quỹ trận pháp',()=>qiSetupFund(handle));
    safe('cảnh báo âm mưu trong tông',()=>qiSetupCouncilWatch(handle));
    safe('thu hồi đồ từ động phủ tông môn',()=>qiSetupEvacuation(handle));
    safe('linh mạch tông môn',()=>qiSetupVein(handle));
    safe('linh tuyền theo địa thế',()=>qiSetupSprings(handle));
    safe('màu linh tuyền',()=>qiSetupCloudTint(mod));
    safe('spring legend',()=>qiCloudLegend(handle));
    safe('khiêu chiến sơn trại',()=>qiBandSetup(handle));
    safe('giữ vật phẩm cho các bộ kinh mạch',()=>setupLayoutReserve(handle));
    safe('bảo vệ bộ kinh mạch khi bán nơi khác',()=>qiOtherLayoutSales(handle));
    safe('xem trước đan dược',()=>setupApothecary(handle));
    safe('điều chỉnh giá luống',()=>setupBedPrices(handle));
    if(typeof setupTrackingUI==='function')safe('tùy chọn theo dõi',()=>setupTrackingUI(handle));
    if(typeof setupDelivery==='function')safe('đơn trả trước',()=>setupDelivery(handle));
    if(typeof setupStockUI==='function')safe('giao hàng có sẵn',()=>setupStockUI(handle));
    if(typeof setupStoreUI==='function')safe('giao hàng từ cửa tiệm',()=>setupStoreUI(handle));
    safe('lọc đồ chưa dùng',()=>qiSetupUnusedBar(handle));
    safe('đánh dấu để bán',()=>qiSaleUI(handle));
    safe('kinh mạch khi chiến đấu',()=>qiSetupCombatSets(handle));
    safe('tốc độ bổ sung',()=>setupBattleSpeed(handle));
    safe('danh sách sư phụ',()=>setupMasters(handle));
    safe('xem trước khi săn',()=>setupHuntDrops(handle));
    safe('thông tin hành trình',()=>setupVisits(handle));
    safe('tùy chọn địa điểm',()=>qiSetupPlaceFilters(handle));
    safe('sinh trưởng linh dược',()=>setupGardens(handle));
    safe('xem trước động phủ tại phủ đệ',()=>qiSetupManors(handle));
    safe('dự trữ hạt giống',()=>qiSetupReserve(handle));
    safe('kho liên kết',()=>qiSetupSharedStorage(handle));
    safe('phân công gia tộc',()=>qiSetupHousehold(handle));
    safe('cống nạp của chư hầu',()=>qiSetupTribute(handle));
    loadStipends();
    safe('phẩm cấp xưởng',()=>qiSetupAutoGrade(handle));
    safe('kho',()=>qiSetupTreasury(handle));
    safe('tín nhiệm',()=>qiSetupTrust(handle));
    safe('điều kiện linh tuyền',()=>qiSetupRanks(handle));
    safe('khiêu chiến giành lãnh thổ',()=>qiSetupTerritory(handle));
    safe('thẻ ngoại giao',()=>qiSetupChallengeCards(mod));
    safe('khiêu chiến tại phủ',()=>qiSetupManorChallenge(mod));
    safe('nút tranh sản nghiệp',()=>qiSetupHoldingChallenge(mod));
    safe('sự kiện hội võ trong vùng',()=>qiSetupCupRow(handle));
    safe('khảo sát sản nghiệp',()=>qiSetupSurvey(handle));
    safe('hướng dẫn cấp và danh hiệu',()=>qiSetupProgression(handle));
    safe('ảnh hưởng của chỉ số quản lý',()=>qiSetupEffects(handle));
    safe('lối tắt nhân sự',()=>qiSetupRosterShortcut(handle));
    safe('dấu hiệu',()=>qiSetupTrustBadges(handle));
    safe('chuyển đồ',()=>qiSetupManorTransfer(handle));
    safe('số lượng trong kho',()=>qiSetupStorageInput(handle));
    safe('đồ chưa dùng trong kho',()=>qiSetupUnusedStorage(handle));
    safe('mục hậu cần',()=>qiSetupLogisticsEntry(handle));
    safe('luyện chế tại nhà',()=>setupLocalRecipes(handle));
    safe('ủ thủ công',()=>setupManualBrewing(handle));
    safe('tự chọn con giống',()=>qiSetupStockPicker(handle));
    safe('gia tộc thu hoạch',()=>setupCollection(handle));
    safe('hậu cần',()=>setupStanding(handle));
    safe('bổng lộc tông môn',()=>setupStipends(handle));
    displayHook('characterStats', (rows)=>{
      prognosis=forecast();
      if (!prognosis || !Array.isArray(rows)) return rows;
      return [...rows,{key:ID+'_time',label:ROW,value:prognosis.value}];
    });
    displayHook('mapTooltip',(rows,info)=>{
      if (!info.slot) return rows;
      const rating=caveAt(info.slot),label=caveTooltip(rating);
      if(qiSpringsOn){
        const spring=rating?.spring||read(ctx=>{
          if(ctx.run.viTri===info.slot||ctx.run.daKhamPha?.includes(info.slot))
            return qiSpringLabel(ctx,info.slot);
        });
        if(spring)label.push(spring);
      }
      if(qiBandsReady){
        const band=safe('sơn trại trên bản đồ',()=>read(ctx=>(ctx.run.viTri===info.slot||ctx.run.daKhamPha?.includes(info.slot))?qiBandNotice(ctx,info.slot):''));
        if(band)label.push(band);
      }
      const fishing=safe('thông tin câu cá',()=>fishingText(info.slot));
      if(fishing?.length) label.unshift(...fishing);
      if(compactVisits()) {
        const note=visitNote(info.slot);
        if(note) label.unshift(note);
      }
      return label?.length ? [...rows,...label] : rows;
    });
    displayHook('itemCard',(card,info)=>{
      if (!info.item || info.piece) return card;
      const use=pouchView().tags.get(info.item);
      const herb=safe('ước tính linh dược',()=>herbPreview(info.item));
      const brews=safe('công thức ủ',()=>qiBrewHints(info.item),[]);
      if (!use && !herb && !brews.length) return card;
      return {...card,extra:[...(card.extra||[]), ...brews, ...(herb?[herb]:[]), ...(use?use.detail.split('\n'):[])]};
    });
  },
  ready(api,handle) {
    if (live) return;
    tt=api;mod=handle;live=true;
    safe('điều kiện thăng bậc',qiRanksReady);
    safe('bảng lãnh thổ',()=>qiTerritoryReady(handle));
    safe('kiểm tra sơn trại',qiBandReady);
    for(const fn of estateReadyListeners)fn();
    // Restoring a save can mount the location panel before the map finishes
    // loading. Register it here so its first render can read and subscribe.
    safe('đăng ký địa điểm',()=>handle.ui.addSlot('placeInfo',{
      id:'cave',title:'Xếp hạng động phủ',mount:addPlace
    }));
    safe('dấu câu cá',()=>handle.ui.addSlot('mapLayer',{
      id:'fishing',title:'Điểm câu cá',mount:fishingLayer
    }));
    safe('bộ lọc bản đồ',qiStartPlaceFilters);
    safe('bản đồ linh tuyền',qiStartClouds);
    safe('tự động lưu',()=>{qiSaveHistory=qiAutosaves()});
    safe('giao diện di động',attach);
    safe('bảng chăm sóc',()=>handle.ui.addPanel({id:'tending_status',title:'Bảng chăm sóc',mount:tendingStatus}));
    for(const kind of ['clan','sect']){
      if([...qiTreasuryOrders.keys()].some(id=>id.startsWith('sect:')===(kind==='sect')))
        safe(kind+' tình hình rút linh thạch',()=>handle.ui.addPanel({id:kind+'_draw',title:kind==='sect'?'Rút từ kho tông':'Rút từ kho nhà',mount:root=>qiTreasuryPanel(root,kind)}));
    }
    if(stipends.size)safe('tình hình lĩnh bổng lộc',()=>handle.ui.addPanel({id:'stipend_status',title:'Tình hình lĩnh bổng lộc',mount:stipendStatus}));
    safe('mục tiêu luyện chế',()=>handle.ui.addPanel({id:'targets',title:'Theo dõi và giao hàng',mount:mountTargets}));
  }
});
})();
