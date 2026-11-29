import { Fragment } from 'react';
import type { GameView, RequirementCheck } from '../../engine/types';

const OP_SYMBOL: Record<string, string> = {
  '>=': '≥',
  '<=': '≤',
  '>': '>',
  '<': '<',
  '==': '=',
};

function RequirementChip({ check }: { check: RequirementCheck }) {
  // 同一 group 的条件是「或」关系，整体结果看 groupOk
  const ok = check.groupOk ?? check.ok;
  const text = `${check.label} ${OP_SYMBOL[check.op] ?? check.op} ${check.value}`;
  const suffix = ok
    ? ''
    : check.blocked
      ? `（${check.blockedBy ?? 'debuff'}：必定失败）`
      : check.luckFallback
        ? `（缺 ${check.gap}，可幸运抵）`
        : `（缺 ${check.gap}）`;
  return <span className={`req ${ok ? 'ok' : 'no'}`}>{text + suffix}</span>;
}

export function OptionList({
  view,
  cheatActive,
  onSelect,
}: {
  view: GameView;
  cheatActive: boolean;
  onSelect: (optionId: string) => void;
}) {
  if (!view.event) return null;

  return (
    <div className="options">
      {view.event.options.map((option) => {
        const disabled = !option.selectable || view.ended;
        return (
          <button
            key={option.id}
            className={`option${option.masked ? ' fogged' : ''}`}
            disabled={disabled}
            onClick={() => onSelect(option.id)}
          >
            <span className="letter">{option.letter}</span>
            <span className="body">
              <span className="text">{option.text}</span>
              {option.requirements.length > 0 ? (
                <span className="meta-line">
                  {option.requirements.map((check, i) => {
                    const prev = option.requirements[i - 1];
                    const showOr = Boolean(check.group) && prev?.group === check.group;
                    return (
                      <Fragment key={`${check.target}-${i}`}>
                        {showOr ? <span className="req-or">或</span> : null}
                        <RequirementChip check={check} />
                      </Fragment>
                    );
                  })}
                </span>
              ) : null}
              {option.preview ? (
                <span className="preview">
                  <span className="tag">{view.foresight.source === 'eventConfig' ? '已知' : '预知'}</span>
                  <span>{option.preview}</span>
                </span>
              ) : null}
              {!option.selectable && option.reason ? (
                <span className="option-reason">{option.reason}</span>
              ) : null}
              {option.selectable && option.reason && !option.preview ? (
                <span className="option-reason" style={{ color: '#8a6412' }}>
                  {option.reason}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
      {cheatActive ? (
        <div className="small-reason" style={{ color: '#8a6412' }}>
          作弊卡已装填：本次选择将无视全部判定条件，直接走成功分支（扣 1 张作弊卡、幸运 -5）
        </div>
      ) : null}
    </div>
  );
}
