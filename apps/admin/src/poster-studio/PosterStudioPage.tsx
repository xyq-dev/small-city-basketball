import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PosterStudioContext } from './context';
import PosterPage from './PosterPage';
import TournamentPage from './tournament/page';
import 'virtual:poster-studio.css';

type Props = {
  scopeKey: string;
  canGenerateImages: boolean;
  onUnauthorized?: () => void;
};

function ScopedPosterStudio({ scopeKey, canGenerateImages, onUnauthorized }: Props) {
  const { pathname } = useLocation();
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);
  return (
    <PosterStudioContext.Provider
      value={{ scopeKey, canGenerateImages, portalContainer, onUnauthorized }}
    >
      <div className="scb-poster-studio" ref={setPortalContainer}>
        <div className="scb-poster-content">
          {pathname.replace(/\/$/, '') === '/posters/tournament' ? (
            <TournamentPage />
          ) : (
            <PosterPage />
          )}
        </div>
        <aside className="scbp-studio-scope-notice" aria-label="海报工作室使用说明">
          宣传草稿与排赛预演 · 仅保存在当前账号和机构的本设备 · 不会修改正式赛事、赛程或比分
        </aside>
      </div>
    </PosterStudioContext.Provider>
  );
}

export function PosterStudioPage(props: Props) {
  return (
    <ScopedPosterStudio
      key={JSON.stringify([props.scopeKey, props.canGenerateImages])}
      {...props}
    />
  );
}
