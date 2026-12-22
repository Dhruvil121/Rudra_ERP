import { useState } from 'react';
import { X, Calculator as CalcIcon } from 'lucide-react';

export default function FloatingCalculator({ onClose }) {
    const [display, setDisplay] = useState('0');
    const [prev, setPrev] = useState(null);
    const [op, setOp] = useState(null);
    const [fresh, setFresh] = useState(true);
    const [memory, setMemory] = useState(0);
    const [tape, setTape] = useState([]);

    const currentVal = () => parseFloat(display) || 0;

    const pushTape = (expr, result) => {
        setTape((t) => [`${expr} = ${result}`, ...t].slice(0, 6));
    };

    const inputDigit = (d) => {
        if (fresh) {
            setDisplay(d === '.' ? '0.' : String(d));
            setFresh(false);
        } else {
            if (d === '.' && display.includes('.')) return;
            setDisplay((curr) => (curr === '0' && d !== '.' ? String(d) : curr + String(d)));
        }
    };

    const applyOp = (nextOp) => {
        const val = currentVal();
        if (prev !== null && op && !fresh) {
            const res = compute(prev, val, op);
            pushTape(`${prev} ${op} ${val}`, res);
            setPrev(res);
            setDisplay(String(res));
        } else {
            setPrev(val);
        }
        setOp(nextOp);
        setFresh(true);
    };

    const compute = (a, b, operator) => {
        let res = b;
        if (operator === '+') res = a + b;
        else if (operator === '-') res = a - b;
        else if (operator === '×') res = a * b;
        else if (operator === '÷') res = b !== 0 ? a / b : 0;
        return Number(res.toFixed(6));
    };

    const handleEquals = () => {
        if (prev === null || !op) return;
        const val = currentVal();
        const res = compute(prev, val, op);
        pushTape(`${prev} ${op} ${val}`, res);
        setDisplay(String(res));
        setPrev(null);
        setOp(null);
        setFresh(true);
    };

    const handlePercent = () => {
        const val = currentVal();
        const res = prev !== null ? Number(((prev * val) / 100).toFixed(6)) : Number((val / 100).toFixed(6));
        setDisplay(String(res));
        setFresh(true);
    };

    const handleSqrt = () => {
        const val = currentVal();
        const res = val >= 0 ? Number(Math.sqrt(val).toFixed(6)) : 0;
        pushTape(`√(${val})`, res);
        setDisplay(String(res));
        setFresh(true);
    };

    const handleSquare = () => {
        const val = currentVal();
        const res = Number((val * val).toFixed(6));
        pushTape(`${val}²`, res);
        setDisplay(String(res));
        setFresh(true);
    };

    const handleBackspace = () => {
        if (fresh) return;
        setDisplay((curr) => (curr.length > 1 ? curr.slice(0, -1) : '0'));
    };

    const btnBase = 'h-9 rounded border text-xs font-bold transition-colors cursor-pointer select-none';
    const numBtn = `${btnBase} bg-white hover:bg-slate-100 border-slate-300 text-slate-900`;
    const opBtn = `${btnBase} bg-slate-200 hover:bg-slate-300 border-slate-300 text-[#0f2942]`;
    const eqBtn = `${btnBase} bg-[#0d9488] hover:bg-[#0f766e] border-[#0f766e] text-white`;

    return (
        <div className="plus-shell-chrome no-print fixed bottom-10 left-3 lg:left-[172px] z-50 w-72 bg-white rounded-md border-2 border-[#0f2942] shadow-2xl overflow-hidden">
            <div className="px-3 py-1.5 bg-[#0f2942] text-white flex items-center justify-between text-xs font-bold">
                <span className="inline-flex items-center gap-1.5">
                    <CalcIcon className="w-3.5 h-3.5 text-teal-300" />
                    ERP Calculator {memory !== 0 ? `(M: ${memory})` : ''}
                </span>
                <button
                    type="button"
                    onClick={onClose}
                    className="p-0.5 hover:bg-white/15 rounded cursor-pointer"
                    aria-label="Close Calculator"
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            </div>

            <div className="p-2.5 bg-[#e8ebee] space-y-2">
                <div className="bg-white border border-slate-300 rounded px-2.5 py-2 text-right">
                    <div className="text-[10px] text-slate-400 h-3.5 font-mono truncate">
                        {prev !== null && op ? `${prev} ${op}` : tape[0] || ''}
                    </div>
                    <div className="text-xl font-black text-[#0f2942] font-mono tabular-nums truncate">
                        {display}
                    </div>
                </div>

                {tape.length > 0 && (
                    <div className="bg-white/80 border border-slate-200 rounded px-2 py-1 max-h-16 overflow-y-auto text-[10px] font-mono text-slate-600 space-y-0.5">
                        {tape.map((line, i) => (
                            <div key={i} className="text-right truncate">{line}</div>
                        ))}
                    </div>
                )}

                <div className="grid grid-cols-5 gap-1">
                    <button type="button" onClick={() => { setDisplay('0'); setPrev(null); setOp(null); setFresh(true); }} className="h-8 rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer">AC</button>
                    <button type="button" onClick={() => setDisplay(String(memory))} className={opBtn}>MR</button>
                    <button type="button" onClick={() => setMemory((m) => Number((m - currentVal()).toFixed(6)))} className={opBtn}>M-</button>
                    <button type="button" onClick={() => setMemory((m) => Number((m + currentVal()).toFixed(6)))} className={opBtn}>M+</button>
                    <button type="button" onClick={() => setDisplay(String(-currentVal()))} className={opBtn}>+/-</button>

                    <button type="button" onClick={() => inputDigit('7')} className={numBtn}>7</button>
                    <button type="button" onClick={() => inputDigit('8')} className={numBtn}>8</button>
                    <button type="button" onClick={() => inputDigit('9')} className={numBtn}>9</button>
                    <button type="button" onClick={() => applyOp('÷')} className={opBtn}>÷</button>
                    <button type="button" onClick={handlePercent} className={opBtn}>%</button>

                    <button type="button" onClick={() => inputDigit('4')} className={numBtn}>4</button>
                    <button type="button" onClick={() => inputDigit('5')} className={numBtn}>5</button>
                    <button type="button" onClick={() => inputDigit('6')} className={numBtn}>6</button>
                    <button type="button" onClick={() => applyOp('×')} className={opBtn}>×</button>
                    <button type="button" onClick={handleSqrt} className={opBtn}>√</button>

                    <button type="button" onClick={() => inputDigit('1')} className={numBtn}>1</button>
                    <button type="button" onClick={() => inputDigit('2')} className={numBtn}>2</button>
                    <button type="button" onClick={() => inputDigit('3')} className={numBtn}>3</button>
                    <button type="button" onClick={() => applyOp('-')} className={opBtn}>-</button>
                    <button type="button" onClick={handleSquare} className={opBtn}>x²</button>

                    <button type="button" onClick={() => inputDigit('0')} className={numBtn}>0</button>
                    <button type="button" onClick={() => inputDigit('00')} className={numBtn}>00</button>
                    <button type="button" onClick={() => inputDigit('.')} className={numBtn}>.</button>
                    <button type="button" onClick={() => applyOp('+')} className={opBtn}>+</button>
                    <button type="button" onClick={handleBackspace} className={opBtn}>⌫</button>
                </div>

                <div className="grid grid-cols-4 gap-1">
                    <button type="button" onClick={() => { setDisplay('0'); setFresh(true); }} className={opBtn}>CE</button>
                    <button type="button" onClick={() => setTape([])} className={opBtn}>Clr</button>
                    <button type="button" onClick={handleEquals} className={`${eqBtn} col-span-2`}>=</button>
                </div>
            </div>
        </div>
    );
}
