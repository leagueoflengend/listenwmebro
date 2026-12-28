const {createGarden,checkIn,writeDiary}=require('../garden'),{createPlanets}=require('../planet'),pets=require('../pets'),flowers=require('../flowers');
const DAY=86400000,MIN=60000,zero=Date.parse("2026-12-28T08:00:00+07:00");
// Dùng chuỗi số cố định để so sánh các lần chỉnh giá. Chỉ chạy trong tiến trình mô phỏng.
if (require.main === module) for(const [minutes,runs] of [[10,1],[60,50],[120,50]]){
    let final=0,month=0,reach=[];
    for(let seed=1;seed<=runs;seed++){
        let state=seed;Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
        const g=createGarden(),p=createPlanets(g,u=>u),pair=['an','vy'],online=new Set(pair),users=new Map(pair.map(account=>[account,{account}]));
        let t=zero;
        const act=(action,who='an',id)=>p.act(who,{action,id},t,users);
        act('pair','an','vy');act('pair','vy','an');
        const bank=()=>pair.reduce((sum,u)=>sum+(g.wallets[u]?.coins||0),0);
        let first=0;
        for(let i=1;i<=100;i++){
         t=zero+(i-1)*DAY;
         for(const u of pair) {
            checkIn(g,u,t);
            if(minutes!==60) writeDiary(g,u,{note:'hi'},t);
         }
         if(pets.harvestReady(g))pets.harvest(g,t);
         if(minutes>10) p.mark('an','game',t,'vy');
         for(let m=0;m<=minutes*2;m++){
            t=zero+(i-1)*DAY+m*30000;
            p.sync(t,online,m<minutes*2);
         }
         act('task');
         if(minutes>=30)act('chest');
         if(minutes>10){
            if(!g.pets.length&&g.wallets.an.coins>=100)pets.buy(g,'an','cat',{},t);
            const pet=g.pets[0];
            if(pet){
                const feeder=pair[i%2],w=g.wallets[feeder];
                if(!w.food)pets.buy(g,feeder,'food',{},t);
                pets.care(g,feeder,pet.id,'feed',t);
                for(const u of pair){
                   const result=pets.care(g,u,pet.id,'play',t);
                   if(!result.error)p.mark(u,'care',t);
                }
                for(let j=0;j<(minutes===60?2:3);j++){act('go','an',pet.id);t+=30*MIN;act('return')}
            }
            if(minutes===120){
              for(const u of pair)act('plant',u);
              t+=60*MIN;
              for(const u of pair){act('pick',u);act('gift',u);}
              for(const u of pair) if(g.wallets[u].coins>=200)pets.buy(g,u,'seed-lotus',{},t);
              for(let n=0;n<6;n++){for(const f of g.flowers)flowers.water(g,f.id,t);t+=120*MIN}
              for(const f of [...g.flowers])flowers.pick(g,f.id,t);
            }
            act('task');
         }
         if(i===30) month+=bank();
         if(!first&&bank()>=30000)first=i;
        }
        if(first) reach.push(first);final+=bank()
    }
    console.log({minutes,firstMonthDaily:month/(runs*60),avg100:final/(runs*200),daysTo30k:reach.length?[Math.min(...reach),Math.max(...reach)]:null});
}
