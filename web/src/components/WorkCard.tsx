import { ArrowUpRight } from 'lucide-react';
import { cardBackground } from '../lib/share-card';
import { displayCover } from '../lib/cover-style';

interface WorkCardProps {
  work: {
    name: string;
    cardTone?: string;
    tagline: string;
    description: string;
    cover?: string | null;
    certificateId: string;
    createdAt: string;
    feelings?: string[];
  };
  onOpen: () => void;
}

/** The collection and sample entry use the same real work and cover. */
export function WorkCard({ work, onOpen }: WorkCardProps) {
  const date = new Date(work.createdAt);
  const dateLabel = Number.isNaN(date.getTime()) ? work.createdAt : date.toLocaleDateString('zh-CN');
  return (
    <button type="button" className="work-card work-card--gallery" onClick={onOpen}>
      <span className="work-card__art" style={cardBackground(work)} aria-hidden="true">
        {work.cover && <img style={{opacity: .3, mixBlendMode:"luminosity"}} src={displayCover(work.cover)} alt="" loading="lazy" />}
        <span className="work-card__edition">SUNSHINE <small>DIGITAL SCENT</small></span>
        <span className="work-card__print-title">{work.name}</span>
        <ArrowUpRight size={17} className="work-card__open-icon" />
      </span>
      <span className="work-card__body">
        <span className="work-card__kind">数字气味作品</span>
        <span className="work-card__name">{work.name}</span>
        <span className="work-card__description">{work.tagline || work.description}</span>
        {(work.feelings?.length ?? 0) > 0 && (
          <span className="work-card__tags">
            {work.feelings!.map((feeling) => <em key={feeling}>{feeling}</em>)}
          </span>
        )}
        <span className="work-card__record">
          <span>{dateLabel}</span>
          <span>{work.certificateId}</span>
        </span>
      </span>
    </button>
  );
}
