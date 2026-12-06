import { useEffect, useRef, useState } from 'react';
import { BedDouble, CheckCircle2, IndianRupee, MessageCircle, TrendingUp } from 'lucide-react';

/** A light-weight 3D scene built with CSS 3D transforms (no WebGL): follows the mouse, floats, and spins cubes. */
export function Hero3D({ primary, accent }: { primary: string; accent: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 14, y: -22 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
        const py = (e.clientY - (r.top + r.height / 2)) / window.innerHeight;
        setTilt({ x: 14 - py * 16, y: -22 + px * 26 });
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);
  const bars = [42, 58, 51, 74, 66, 88, 79];
  const beds = ['v', 'o', 'o', 's', 'v', 'o', 'o', 'v', 'o', 's', 'o', 'v'];
  const bedColor = { v: '#22C55E', o: '#EF4444', s: '#F59E0B' } as const;
  return (
    <div ref={ref} className="lp-scene relative mx-auto h-[420px] w-full max-w-[560px] select-none sm:h-[480px]" aria-hidden>
      <div className="lp-stage absolute inset-0" style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}>
        {/* main dashboard panel */}
        <div className="lp-layer lp-float-slow absolute left-[6%] top-[10%] w-[82%] rounded-2xl border border-white/20 bg-white/10 p-4 shadow-2xl backdrop-blur-md" style={{ transform: 'translateZ(0px)' }}>
          <div className="mb-3 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-green-400" /><span className="ml-2 h-2 w-24 rounded bg-white/30" /></div>
          <div className="grid grid-cols-3 gap-2">
            {[['Students', '486'], ['Collected', '₹3.2L'], ['Present', '96%']].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white/10 p-2.5"><p className="text-[10px] text-white/60">{k}</p><p className="text-lg font-bold text-white">{v}</p></div>
            ))}
          </div>
          <div className="mt-3 flex h-28 items-end gap-2 rounded-xl bg-white/5 p-3">
            {bars.map((h, i) => <div key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%`, background: `linear-gradient(to top, ${primary}, ${accent})` }} />)}
          </div>
          <div className="mt-3 grid grid-cols-6 gap-1.5">
            {beds.map((b, i) => <div key={i} className="flex h-7 items-center justify-center rounded-md" style={{ background: bedColor[b as keyof typeof bedColor] }}><BedDouble className="h-3.5 w-3.5 text-white" /></div>)}
          </div>
        </div>
        {/* floating cards at different depths */}
        <div className="lp-layer lp-float absolute left-[-2%] top-[2%] rounded-xl bg-white px-3 py-2 shadow-xl" style={{ transform: 'translateZ(110px)' }}>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-100"><IndianRupee className="h-3.5 w-3.5 text-green-600" /></span>Fee received · ₹2,500</p>
          <p className="ml-7 text-[10px] text-slate-500">UPI · Receipt SUN/0142</p>
        </div>
        <div className="lp-layer lp-float lp-delay-1 absolute bottom-[10%] right-[-2%] rounded-xl bg-white px-3 py-2 shadow-xl" style={{ transform: 'translateZ(150px)' }}>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"><TrendingUp className="h-4 w-4 text-indigo-600" />Aarav improved +15 pts</p>
          <div className="mt-1 flex gap-0.5">{[1, 2, 3, 4].map((i) => <span key={i} className="text-amber-400">★</span>)}<span className="text-slate-300">★</span></div>
        </div>
        <div className="lp-layer lp-float lp-delay-2 absolute bottom-[2%] left-[4%] flex items-center gap-2 rounded-2xl rounded-bl-sm bg-[#25D366] px-3 py-2 text-xs font-medium text-white shadow-xl" style={{ transform: 'translateZ(80px)' }}>
          <MessageCircle className="h-4 w-4" />Reminder sent to parent
        </div>
        <div className="lp-layer lp-float lp-delay-1 absolute right-[2%] top-[4%] flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-lg" style={{ transform: 'translateZ(60px)' }}>
          <CheckCircle2 className="h-4 w-4 text-green-600" />Attendance saved
        </div>
        {/* cubes */}
        <div className="absolute right-[8%] top-[42%]" style={{ transform: 'translateZ(200px)' }}><div className="lp-cube" style={{ ['--s' as string]: '46px' }}>{Array.from({ length: 6 }, (_, i) => <div key={i} style={{ borderRadius: 6 }} />)}</div></div>
        <div className="absolute left-[-6%] top-[48%]" style={{ transform: 'translateZ(-60px)' }}><div className="lp-cube" style={{ ['--s' as string]: '30px', animationDuration: '24s' }}>{Array.from({ length: 6 }, (_, i) => <div key={i} style={{ borderRadius: 4 }} />)}</div></div>
        <div className="absolute bottom-[-4%] right-[30%]" style={{ transform: 'translateZ(40px)' }}><div className="lp-cube" style={{ ['--s' as string]: '22px', animationDuration: '14s' }}>{Array.from({ length: 6 }, (_, i) => <div key={i} style={{ borderRadius: 3 }} />)}</div></div>
      </div>
    </div>
  );
}
