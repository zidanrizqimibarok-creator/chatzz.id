import React from 'react';

export interface WallpaperOption {
  id: string;
  name: string;
  category: string;
  style: React.CSSProperties;
  description: string;
}

export const WALLPAPER_PRESETS: WallpaperOption[] = [
  {
    id: 'jelly-aurora',
    name: 'Lyinqi Aurora Transparan',
    category: 'Liquid Jelly',
    style: {
      background:
        'radial-gradient(circle at 12% 15%, rgba(125,211,252,0.48), transparent 55%), radial-gradient(circle at 88% 82%, rgba(196,181,253,0.4), transparent 55%), linear-gradient(155deg, #f2f8ff 0%, #ebf2ff 100%)',
    },
    description: 'Kilau kaca jelly lembut dan tembus cahaya',
  },
  {
    id: 'jelly-frost',
    name: 'Kristal Embun',
    category: 'Liquid Jelly',
    style: {
      background:
        'radial-gradient(circle at 80% 18%, rgba(103,232,249,0.42), transparent 55%), linear-gradient(160deg, #f0fdfa 0%, #e0f2fe 100%)',
    },
    description: 'Biru es cerah berpadu sentuhan cyan',
  },
  {
    id: 'jelly-sky',
    name: 'Awan Biru Halus',
    category: 'Pastel',
    style: {
      background: 'linear-gradient(180deg, #f4f9ff 0%, #e0efff 100%)',
    },
    description: 'Gradien biru lembut dan bersih',
  },
  {
    id: 'emerald-serene',
    name: 'Mint Pastel',
    category: 'Pastel',
    style: {
      background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
    },
    description: 'Nuansa hijau mint sejuk dan nyaman',
  },
  {
    id: 'sakura-blush',
    name: 'Lavender Jelly',
    category: 'Pastel',
    style: {
      background: 'linear-gradient(135deg, #faf5ff 0%, #fce7f3 100%)',
    },
    description: 'Sentuhan pastel elegan dan tenang',
  },
  {
    id: 'telegram-night',
    name: 'Obsidian Malam',
    category: 'Gelap',
    style: {
      background:
        'radial-gradient(circle at 20% 20%, rgba(14,165,233,0.22), transparent 55%), linear-gradient(160deg, #070b14 0%, #0d1424 100%)',
    },
    description: 'Gelap berkilau nyaman untuk malam hari',
  },
];

interface Props {
  isOpen: boolean;
  activeWallpaperId: string;
  onClose: () => void;
  onSelectWallpaper: (wallpaperId: string) => void;
}

export const WallpaperModal: React.FC<Props> = ({
  isOpen,
  activeWallpaperId,
  onClose,
  onSelectWallpaper,
}) => {
  if (!isOpen) return null;

  const categories = Array.from(new Set(WALLPAPER_PRESETS.map((w) => w.category)));

  return (
    <div className="ios-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ios-sheet-wide p-5">
        <div className="w-10 h-1.5 bg-slate-400/30 rounded-full mx-auto sm:hidden -mt-2 mb-3" />

        {/* Header */}
        <div className="flex justify-between items-center pb-3 border-b border-white/40">
          <div>
            <h3 className="font-bold text-sm">Latar Obrolan</h3>
            <p className="text-[11px] opacity-65">Pilih tampilan latar kaca jelly</p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full jelly-glass flex items-center justify-center text-sm font-semibold jelly-press"
          >
            &times;
          </button>
        </div>

        {/* Wallpaper Grid */}
        <div className="flex-1 overflow-y-auto py-3 space-y-4">
          {categories.map((cat) => (
            <div key={cat} className="space-y-2">
              <span className="text-[11px] font-semibold opacity-60 uppercase tracking-wider px-1">
                {cat}
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {WALLPAPER_PRESETS.filter((w) => w.category === cat).map((wp) => {
                  const isSelected = activeWallpaperId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      onClick={() => {
                        onSelectWallpaper(wp.id);
                        onClose();
                      }}
                      className={`relative rounded-[24px] overflow-hidden border text-left transition-all p-3 flex flex-col justify-between h-28 group cursor-pointer jelly-press ${
                        isSelected
                          ? 'border-sky-500 ring-2 ring-sky-400/40'
                          : 'border-white/70 hover:border-sky-300'
                      }`}
                      style={wp.style}
                    >
                      <div className="flex justify-between items-start gap-1">
                        <span className="text-[10px] font-semibold bg-white/80 text-slate-900 backdrop-blur-md px-2.5 py-0.5 rounded-full border border-white/80">
                          {wp.name}
                        </span>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center text-[10px] shrink-0">
                            <i className="fa-solid fa-check"></i>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 w-full pointer-events-none">
                        <div className="bg-white/75 text-[8px] font-medium text-slate-900 px-2.5 py-0.5 rounded-full w-3/4 truncate">
                          Halo! 👋
                        </div>
                        <div className="bg-sky-500 text-[8px] font-medium text-white px-2.5 py-0.5 rounded-full w-3/4 ml-auto truncate text-right">
                          Kabar baik!
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-white/40 flex justify-end">
          <button onClick={onClose} className="ios-btn-primary w-full">
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
