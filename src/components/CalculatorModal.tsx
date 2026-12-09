import React, { useEffect, useState } from 'react';
import Decimal from 'decimal.js';
import { Copy, Delete, X } from 'lucide-react';

interface CalculatorModalProps {
  open: boolean;
  onClose: () => void;
}

export const CalculatorModal: React.FC<CalculatorModalProps> = ({ open, onClose }) => {
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<string | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [freshInput, setFreshInput] = useState(true);
  const [tape, setTape] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const compute = (aStr: string, bStr: string, operator: string): string => {
    try {
      const a = new Decimal(aStr);
      const b = new Decimal(bStr);
      let res: Decimal;
      switch (operator) {
        case '+':
          res = a.plus(b);
          break;
        case '-':
          res = a.minus(b);
          break;
        case '*':
          res = a.times(b);
          break;
        case '/':
          if (b.isZero()) return 'Error';
          res = a.div(b);
          break;
        default:
          return bStr;
      }
      return res.toDecimalPlaces(6).toString();
    } catch {
      return 'Error';
    }
  };

  const pressDigit = (d: string) => {
    if (display === 'Error') {
      setDisplay(d === '.' ? '0.' : d);
      setFreshInput(false);
      return;
    }
    if (freshInput) {
      setDisplay(d === '.' ? '0.' : d);
      setFreshInput(false);
    } else {
      if (d === '.' && display.includes('.')) return;
      setDisplay(display === '0' && d !== '.' ? d : display + d);
    }
  };

  const pressOperator = (nextOp: string) => {
    if (display === 'Error') return;
    if (stored !== null && op && !freshInput) {
      const result = compute(stored, display, op);
      setTape((prev) => [`${stored} ${op} ${display} = ${result}`, ...prev].slice(0, 8));
      setDisplay(result);
      setStored(result === 'Error' ? null : result);
    } else {
      setStored(display);
    }
    setOp(nextOp);
    setFreshInput(true);
  };

  const pressPercent = () => {
    if (display === 'Error') return;
    try {
      const cur = new Decimal(display);
      if (stored !== null && op && (op === '+' || op === '-')) {
        const pct = new Decimal(stored).times(cur).div(100);
        setDisplay(pct.toDecimalPlaces(6).toString());
      } else {
        setDisplay(cur.div(100).toDecimalPlaces(6).toString());
      }
      setFreshInput(true);
    } catch {
      setDisplay('Error');
    }
  };

  const pressEquals = () => {
    if (stored === null || !op || display === 'Error') return;
    const result = compute(stored, display, op);
    setTape((prev) => [`${stored} ${op} ${display} = ${result}`, ...prev].slice(0, 8));
    setDisplay(result);
    setStored(null);
    setOp(null);
    setFreshInput(true);
  };

  const pressBackspace = () => {
    if (freshInput || display === 'Error') {
      setDisplay('0');
      setFreshInput(true);
      return;
    }
    const next = display.length <= 1 ? '0' : display.slice(0, -1);
    setDisplay(next);
  };

  const pressClear = () => {
    setDisplay('0');
    setStored(null);
    setOp(null);
    setFreshInput(true);
  };

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        pressDigit(e.key);
      } else if (['+', '-', '*', '/'].includes(e.key)) {
        e.preventDefault();
        pressOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        pressPercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        pressEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressBackspace();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        pressClear();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  if (!open) return null;

  const btnBase =
    'h-12 rounded-xl font-semibold text-base transition-colors active:scale-[0.98] flex items-center justify-center';

  return (
    <div className="fixed bottom-5 right-5 z-50 w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden no-print">
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
        <span className="text-sm font-semibold">VN Cart Calculator</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(display);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
            title="Copy Result"
            className="px-2 py-1 rounded text-xs bg-slate-800 hover:bg-slate-700 flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3">
        <div className="rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-right">
          <div className="text-xs font-mono text-slate-500 h-4 truncate">
            {stored !== null ? `${stored} ${op || ''}` : ''}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {display}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <button type="button" onClick={pressClear} className={`${btnBase} bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 hover:bg-rose-100`}>
            AC
          </button>
          <button type="button" onClick={pressBackspace} className={`${btnBase} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200`}>
            <Delete className="w-4 h-4" />
          </button>
          <button type="button" onClick={pressPercent} className={`${btnBase} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200`}>
            %
          </button>
          <button type="button" onClick={() => pressOperator('/')} className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700`}>
            ÷
          </button>

          {['7', '8', '9'].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-100`}>
              {d}
            </button>
          ))}
          <button type="button" onClick={() => pressOperator('*')} className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700`}>
            ×
          </button>

          {['4', '5', '6'].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-100`}>
              {d}
            </button>
          ))}
          <button type="button" onClick={() => pressOperator('-')} className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700`}>
            −
          </button>

          {['1', '2', '3'].map((d) => (
            <button key={d} type="button" onClick={() => pressDigit(d)} className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-100`}>
              {d}
            </button>
          ))}
          <button type="button" onClick={() => pressOperator('+')} className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700`}>
            +
          </button>

          <button
            type="button"
            onClick={() => {
              if (display !== '0' && display !== 'Error') {
                setDisplay(display.startsWith('-') ? display.slice(1) : `-${display}`);
              }
            }}
            className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700`}
          >
            ±
          </button>
          <button type="button" onClick={() => pressDigit('0')} className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700`}>
            0
          </button>
          <button type="button" onClick={() => pressDigit('.')} className={`${btnBase} bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700`}>
            .
          </button>
          <button type="button" onClick={pressEquals} className={`${btnBase} bg-emerald-600 text-white hover:bg-emerald-700`}>
            =
          </button>
        </div>

        {tape.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 max-h-24 overflow-y-auto space-y-1">
            {tape.map((line, i) => (
              <div key={i} className="text-[11px] font-mono text-slate-500 dark:text-slate-400 text-right">
                {line}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
