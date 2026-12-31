// Rút nét từ ảnh đã thu nhỏ trên máy. Không dùng canvas của bảng chung.
(function () {
    function edges(rgba, n) {
        const gray = new Float32Array(n*n);
        const soft = new Float32Array(n*n);
        const strength = new Float32Array(n*n);
        const direction = new Int16Array(n*n);
        for (let i=0; i<gray.length; i++) {
            const j=i*4;
            gray[i] = .299*rgba[j] + .587*rgba[j+1] + .114*rgba[j+2];
        }
        // Làm dịu nhiễu, đo độ tương phản theo hai chiều bằng bộ lọc Sobel.
        for (let i=n+1; i<gray.length-n-1; i++) {
            soft[i] = (4*gray[i] + 2*(gray[i-1]+gray[i+1]+gray[i-n]+gray[i+n])
                + gray[i-n-1]+gray[i-n+1]+gray[i+n-1]+gray[i+n+1])/16;
        }
        for (let y=2; y<n-2; y++) for (let x=2; x<n-2; x++) {
            const i=y*n+x;
            const a=soft[i+n+1]-soft[i-n-1], b=soft[i-n+1]-soft[i+n-1];
            const dx=a+b+2*(soft[i+1]-soft[i-1]), dy=a-b+2*(soft[i+n]-soft[i-n]);
            strength[i]=Math.hypot(dx,dy);
            direction[i]=Math.abs(dy)<.414*Math.abs(dx) ? 1 :
                Math.abs(dx)<.414*Math.abs(dy) ? n : dx*dy>0 ? n+1 : n-1;
        }
        // Chỉ giữ đỉnh tương phản để nét phác mảnh.
        const peaks = new Float32Array(n*n);
        for (let i=0; i<peaks.length; i++) {
            const d=direction[i];
            if (strength[i]>strength[i-d] && strength[i]>=strength[i+d]) peaks[i]=strength[i];
        }
        return peaks;
    }

    // Tìm điểm gần nhất trong một vùng nhỏ. Càng xa mẫu, lực hút càng yếu.
    function attract(mask, n, x, y, radius, amount) {
        let best=radius*radius, tx=x, ty=y;
        for (let j=Math.max(0,Math.floor(y-radius)); j<=Math.min(n-1,y+radius); j++) {
            for (let i=Math.max(0,Math.floor(x-radius)); i<=Math.min(n-1,x+radius); i++) {
                if (!mask[j*n+i]) continue;
                const d=(x-i-.5)**2+(y-j-.5)**2;
                if (d<best) { best=d; tx=i+.5; ty=j+.5; }
            }
        }
        const weight=amount*(1-best/(radius*radius));
        return [x+(tx-x)*weight, y+(ty-y)*weight];
    }
    // Nối các điểm biên lân cận theo hướng đang đi. Giữ đường dài, bỏ nhiễu vụn.
    function contours(mask, n) {
        const left = mask.slice(), paths = [];
        function walk(start) {
            const points = [];
            let i = start, dx = 0, dy = 0;
            for (;;) {
                const x = i % n, y = Math.floor(i/n);
                let best = Infinity, next = -1;
                for (let v=-2; v<=2; v++) for (let u=-2; u<=2; u++) {
                    if (x+u<0 || x+u>=n || y+v<0 || y+v>=n) continue;
                    const j = i+v*n+u;
                    if (!left[j]) continue;
                    const distance = u*u+v*v;
                    const score = distance - .45*(dx*u + dy*v);
                    if (distance<=5 && score<best) { best=score; next=j; }
                }
                if (next<0) return points;
                dx = next%n-x;
                dy = Math.floor(next/n)-y;
                left[next]=0;
                points.push(next);
                i=next;
            }
        }
        for (let i=0; i<left.length; i++) {
            if (!left[i]) continue;
            left[i]=0;
            const line=walk(i).reverse().concat(i,walk(i));
            if (line.length>=9) paths.push(line);
        }
        // Chặn thời gian vẽ quá dài với ảnh nhiều chi tiết. Các đoạn nối chung một đầu mút.
        const strokes=[];
        paths.sort((a,b)=>b.length-a.length);
        for (const line of paths.slice(0,220)) {
            let p=[];
            for (let k=0; k<line.length; k+=2) {
                const i=line[k];
                p.push(i%n+.5,Math.floor(i/n)+.5);
                if (p.length>=54) {
                    strokes.push(p);
                    if (strokes.length>=400) return strokes;
                    p=p.slice(-2);
                }
            }
            if (line.length%2===0) {
                const i=line.at(-1);
                p.push(i%n+.5,Math.floor(i/n)+.5);
            }
            if (p.length>2) strokes.push(p);
            if (strokes.length>=400) break;
        }
        return strokes;
    }
    // Giảm bảng màu theo ảnh, rồi gom các ô cùng màu thành dải ngang.
    // Chỉ gửi tọa độ và màu, không gửi file hoặc dữ liệu ảnh gốc.
    function colorBands(rgba, n, budget) {
        for (const step of [2,3,4,6,8]) {
            const side=n/step;
            if (!Number.isInteger(side)) continue;
            const cells=[], bins=new Map();
            for (let y=0;y<n;y+=step) for (let x=0;x<n;x+=step) {
                let r=0,g=0,b=0;
                for (let j=y;j<y+step;j++) for (let i=x;i<x+step;i++) {
                    const k=4*(j*n+i);
                    r+=rgba[k]; g+=rgba[k+1]; b+=rgba[k+2];
                }
                const area=step*step;
                r/=area; g/=area; b/=area;
                if (Math.min(r,g,b)>246) { cells.push(null); continue; }
                const key=(r>>4)*256+(g>>4)*16+(b>>4);
                if (!bins.has(key)) bins.set(key,{r:0,g:0,b:0,count:0,d:Infinity});
                const bin=bins.get(key);
                bin.r+=r; bin.g+=g; bin.b+=b; bin.count++;
                cells.push(bin);
            }
            if (!bins.size) return [];
            const all=[...bins.values()].sort((a,b)=>b.count-a.count);
            for (const v of all) { v.r/=v.count; v.g/=v.count; v.b/=v.count; }
            // Ưu tiên màu phổ biến và các điểm nhấn khác hẳn màu đã chọn.
            let pick=all[0];
            for (let k=0;k<28 && pick;k++) {
                const color=pick;
                let best=0;
                pick=null;
                for (const v of all) {
                    const d=(v.r-color.r)**2+(v.g-color.g)**2+(v.b-color.b)**2;
                    if (d<v.d) { v.d=d; v.color=color; }
                    const score=v.d*Math.sqrt(v.count);
                    if (v.d>24**2 && score>best) { best=score; pick=v; }
                }
            }
            const groups=new Map();
            let cost=0;
            for (let y=0;y<side && cost<=budget;y++) {
                for (let x=0;x<side;) {
                    const from=x, color=cells[y*side+x++]?.color;
                    if (!color) continue;
                    while (x<side && cells[y*side+x]?.color===color) x++;
                    if (!groups.has(color)) groups.set(color,[]);
                    groups.get(color).push(from*step,y*step,x*step,(y+1)*step);
                    cost+=4;
                }
            }
            if (cost>budget) continue;
            const fills=[];
            for (const [color,p] of groups) {
                const c="#"+[color.r,color.g,color.b].map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
                for (let i=0;i<p.length;i+=400) fills.push({c,w:1,bands:true,p:p.slice(i,i+400)});
            }
            return fills;
        }
        return null;
    }
    const api={edges,attract,contours,colorBands};
    if (typeof module !== "undefined") module.exports=api;
    else window.TraceMath=api;
})();
