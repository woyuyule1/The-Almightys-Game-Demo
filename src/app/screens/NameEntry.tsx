import { useRef, useState } from "react";
import type { ChangeEvent, CompositionEvent } from "react";
import {
  createPlayer,
  isReservedName,
  randomPlayer,
  sanitizeNameField,
  validateGivenName,
  validateSurname,
} from "../../engine/names";
import type { DifficultyConfig, NamePools, PlayerIdentity } from "../../engine/types";

export function NameEntry({
  pools,
  initial,
  difficulties,
  difficultyId,
  onDifficultyChange,
  onBack,
  onStart,
}: {
  pools?: NamePools;
  initial?: { surname: string; givenName: string } | null;
  difficulties: DifficultyConfig[];
  difficultyId: string;
  onDifficultyChange: (id: string) => void;
  onBack: () => void;
  onStart: (player: PlayerIdentity) => void;
}) {
  const [surname, setSurname] = useState(initial?.surname ?? "");
  const [givenName, setGivenName] = useState(initial?.givenName ?? "");
  const [touched, setTouched] = useState(false);
  const [taken, setTaken] = useState(false);
  /**
   * 中文输入法合成中标记。
   * 合成期间输入框里是 "shang" 这种拼音，如果用清洗后的值回写，
   * React 会把合成缓冲区冲掉，导致「再打一个字就覆盖掉上一个字」。
   */
  const composingRef = useRef(false);

  const fieldChange = (setter: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
    setTaken(false);
    if (composingRef.current) {
      setter(event.target.value); // 合成中：原样写回，保持 React 值与 DOM 一致
      return;
    }
    setter(sanitizeNameField(event.target.value));
  };

  const fieldCompositionEnd =
    (setter: (value: string) => void) => (event: CompositionEvent<HTMLInputElement>) => {
      composingRef.current = false;
      setter(sanitizeNameField(event.currentTarget.value));
    };

  const surnameError = validateSurname(surname);
  const givenError = validateGivenName(givenName);
  const ready = !surnameError && !givenError;
  const preview = `${surname}${givenName}`;
  const current = difficulties.find((item) => item.id === difficultyId) ?? difficulties[0];
  const hint = current?.hint ?? '';

  const handleRandom = () => {
    const player = randomPlayer(pools);
    setSurname(player.surname);
    setGivenName(player.givenName);
    setTouched(true);
    setTaken(false);
  };

  const handleStart = () => {
    setTouched(true);
    if (!ready) return;
    // 彩蛋：名字里同时有「上」和「帝」——那个人已经存在了
    if (isReservedName(`${surname}${givenName}`)) {
      setSurname("");
      setGivenName("");
      setTaken(true);
      return;
    }
    onStart(createPlayer(surname, givenName));
  };

  return (
    <>
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>给这段人生取个名字</h2>
      </div>

      <div className="name-card">
        <div className="name-row">
          <div className="field">
            <label htmlFor="surname">姓（1-2 字）</label>
            <input
              id="surname"
              value={surname}
              inputMode="text"
              autoComplete="off"
              placeholder="张"
              onChange={fieldChange(setSurname)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={fieldCompositionEnd(setSurname)}
            />
            <span className="error">
              {touched && !taken && surnameError ? surnameError : ""}
            </span>
          </div>
          <div className="field">
            <label htmlFor="given">名（1-2 字）</label>
            <input
              id="given"
              value={givenName}
              inputMode="text"
              autoComplete="off"
              placeholder="三"
              onChange={fieldChange(setGivenName)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={fieldCompositionEnd(setGivenName)}
            />
            <span className="error">
              {touched && !taken && givenError ? givenError : ""}
            </span>
          </div>
        </div>

        <div className="name-preview">
          <div className="preview-row">
            <div
              className="full"
              style={
                preview.trim() ? undefined : { color: "#b9b6c9", fontSize: 18 }
              }
            >
              {preview.trim() || "待取名"}
            </div>
            <button className="random-btn" onClick={handleRandom}>
              随机
            </button>
          </div>
          <div className="tip">只能填中文汉字，姓与名各自 1-2 个字</div>
        </div>

        <button
          className="btn btn-primary"
          onClick={handleStart}
          disabled={touched && !ready}
        >
          {ready ? "开始人生" : "填写后开始"}
        </button>
        <div className="name-taken">{taken ? "该名称已被占用" : ""}</div>
      </div>

      <div className="diff-block">
        <div className="diff-title">难度</div>
        <div className="diff-list">
          {difficulties.map((item) => {
            const active = item.id === difficultyId;
            return (
              <button
                key={item.id}
                className={`diff-card${active ? ' active' : ''}`}
                onClick={() => onDifficultyChange(item.id ?? '')}
              >
                <span className={`diff-name tone-${item.tone ?? 'blue'}`}>{item.label ?? item.id}</span>
                <span className="diff-meta">
                  {item.cheatCards} / {item.rewindCards}
                </span>
              </button>
            );
          })}
        </div>
        <div className="diff-legend">
          <span className="diff-legend-tag">作弊卡 / 回溯卡</span>
          {current?.desc ? <span>· {current.desc}</span> : null}
        </div>
        {hint ? <div className="diff-hint">{hint}</div> : null}
      </div>
    </>
  );
}
