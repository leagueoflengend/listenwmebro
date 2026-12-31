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
    if (typeof module !== "undefined") module.exports={edges,attract};
    else window.TraceMath={edges,attract};
})();
