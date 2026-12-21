import React, { useEffect, useRef } from 'react';

interface Props {
  isOpen: boolean;
  logs: string[];
  onClose: () => void;
}

export const DebugModal: React.FC<Props> = ({ isOpen, logs, onClose }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [isOpen, logs]);

  if (!isOpen) return null;

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet-wide" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 border-b border-slate-400/15 flex items-center justify-between">
          <div className="w-12" />
          <h3 className="text-[15px] font-bold">Aktivitas Koneksi</h3>
          <button
            onClick={onClose}
            className="text-[13px] text-sky-500 font-bold w-12 text-right"
          >
            Tutup
          </button>
        </div>

        <div className="p-4">
          <div
            ref={scrollRef}
            className="h-64 overflow-y-auto space-y-1.5 jelly-glass p-3.5 rounded-[22px] font-mono text-[11px] opacity-85"
          >
            {logs.length === 0 ? (
              <div className="opacity-60 italic text-center py-8">Belum ada aktivitas.</div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className="leading-relaxed break-words">
                  {log
                    .replace(/MQTT/gi, 'Lyinqi Chat')
                    .replace(/EMQX/gi, 'Relay')
                    .replace(/WSS 8084/gi, 'SSL')
                    .replace(/Firebase/gi, 'Vault')}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
