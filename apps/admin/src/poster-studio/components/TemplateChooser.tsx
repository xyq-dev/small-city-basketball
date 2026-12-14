import { useState } from 'react';
import { Dialog } from 'radix-ui';
import { Check, LayoutTemplate, X } from 'lucide-react';
import { usePosterStudio } from '../context';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

const groups = [
  {
    name: '赛前宣传',
    ids: ['pre-single', 'pre-charity', 'pre-prize', 'pre-multi', 'lineup', 'countdown'],
  },
  { name: '比分战报', ids: ['live', 'final', 'charity'] },
  { name: '公益赞助', ids: ['charity-campaign', 'sponsor'] },
  { name: '赛事通知', ids: ['change'] },
];

export function TemplateChooser({
  templates,
  activeId,
  disabled,
  onSelect,
}: {
  templates: readonly { id: string; name: string; description: string }[];
  activeId: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const { portalContainer } = usePosterStudio();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = templates.find((item) => item.id === activeId) ?? templates[0];
  const matches = templates.filter((item) =>
    `${item.name} ${item.description}`.includes(query.trim()),
  );
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <div className="scbp-template-summary">
        <LayoutTemplate size={28} aria-hidden="true" />
        <div>
          <strong>{selected.name}</strong>
          <span>{selected.description}</span>
        </div>
        <Dialog.Trigger asChild>
          <Button type="button" variant="outline" disabled={disabled}>
            更换模板
          </Button>
        </Dialog.Trigger>
      </div>
      <Dialog.Portal container={portalContainer}>
        <Dialog.Overlay className="scbp-template-overlay" />
        <Dialog.Content className="scbp-template-dialog">
          <div className="scbp-template-dialog-heading">
            <div>
              <Dialog.Title>选择海报模板</Dialog.Title>
              <Dialog.Description>12类模板，切换保留已填写内容。</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="关闭模板选择">
                <X size={20} />
              </button>
            </Dialog.Close>
          </div>
          <Input
            aria-label="搜索海报模板"
            placeholder="搜索模板名称或用途"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="scbp-template-groups">
            {groups.map((group) => {
              const items = matches.filter((item) => group.ids.includes(item.id));
              if (!items.length) return null;
              return (
                <section key={group.name} aria-label={group.name}>
                  <h3>{group.name}</h3>
                  <div className="scbp-template-grid">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="scbp-template-card"
                        aria-pressed={item.id === activeId}
                        disabled={disabled}
                        onClick={() => {
                          onSelect(item.id);
                          setOpen(false);
                          setQuery('');
                        }}
                      >
                        <LayoutTemplate aria-hidden="true" size={24} />
                        <span>
                          <strong>{item.name}</strong>
                          <small>{item.description}</small>
                        </span>
                        {item.id === activeId && <Check aria-label="已选中" size={18} />}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
            {!matches.length && (
              <div className="scbp-template-empty scbp-state-empty" role="status">
                <p>没有找到匹配的模板</p>
                <Button type="button" variant="outline" onClick={() => setQuery('')}>
                  清空搜索
                </Button>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
