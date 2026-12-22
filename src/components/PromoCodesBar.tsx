import { useState } from 'react';
import { Check, Copy, MessageCircle, Tag } from 'lucide-react';

export function PromoCodesBar() {
  const [copied, setCopied] = useState<string | null>(null);

  const handleCopy = (code: string) => {
    try {
      void navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard fallback ignored
    }
    setCopied(code);
    window.setTimeout(() => setCopied((prev) => (prev === code ? null : prev)), 1800);
  };

  return (
    <div className="bg-[#0e0d0a] border-b border-[#2b2516] px-4 lg:px-8 py-2">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-[#f5d77f] font-bold uppercase tracking-wider text-[10px]">
            <Tag className="w-3 h-3" />
            <span>Codes Promo :</span>
          </span>
          <button
            type="button"
            onClick={() => handleCopy('DRABO73')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#17150f] border border-[#d4af37]/45 hover:border-[#f5d77f] text-white transition-colors"
            title="Copier le code promo 1XBET"
          >
            <span className="text-gray-300 font-semibold">1XBET :</span>
            <strong className="text-[#f5d77f] font-mono tracking-wide">DRABO73</strong>
            {copied === 'DRABO73' ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3 text-gray-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => handleCopy('DRABO73BF')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#17150f] border border-[#d4af37]/45 hover:border-[#f5d77f] text-white transition-colors"
            title="Copier le code promo BETWINNER"
          >
            <span className="text-gray-300 font-semibold">BETWINNER :</span>
            <strong className="text-[#f5d77f] font-mono tracking-wide">DRABO73BF</strong>
            {copied === 'DRABO73BF' ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3 text-gray-400" />
            )}
          </button>
        </div>
        <a
          href="https://wa.me/22667194768"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-700/50 hover:border-emerald-400 text-emerald-200 font-semibold transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>WhatsApp : <strong className="text-white font-mono">+226 67 19 47 68</strong></span>
        </a>
      </div>
    </div>
  );
}
