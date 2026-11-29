export function RulesScreen({
  onBack,
  onTutorial,
}: {
  onBack: () => void;
  onTutorial: () => void;
}) {
  return (
    <>
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>游戏规则</h2>
      </div>

      <div className="rules">
        <section>
          <h3>这是一场什么样的游戏</h3>
          <ul>
            <li>
              你是玩家，我是上帝，从 0 岁开始，一年一年往下走，直到某一刻结束。
            </li>
            <li>
              每年出现一个由上帝编写的事件、四个选项。选了就看着它发生，然后进入下一年。
            </li>
            <li>没有唯一正解，但或许有重来的机会。</li>
          </ul>
        </section>

        <section>
          <h3>生命</h3>
          <ul>
            <li>生命会随着年龄增长和你的遭遇起起落落。</li>
            <li>撑不住的时候，这一生就到此为止。</li>
          </ul>
        </section>

        <section>
          <h3>六维</h3>
          <ul>
            <li>智商、情商、财商、体能、魅力，越高越办得成事。</li>
            <li>焦虑不一样，它越低，你越稳。</li>
            <li>任何一项走到极端，人生都会以某种方式拐弯——以结局的方式。</li>
          </ul>
        </section>

        <section>
          <h3>金币与负债</h3>
          <ul>
            <li>
              财商会慢慢带来金币，负财商也会使你失去金币，当你成年后，你将需要支付自己的生活费，这将会是一笔不小的开销，记得留足金币。
            </li>
            <li>
              金币允许暂时为负，但一直欠着不还，时间久了总会有人来找你，连续负债的第三年游戏将直接失败，且无法回溯，请时刻牢记。
            </li>
          </ul>
        </section>

        <section>
          <h3>判定</h3>
          <ul>
            <li>有些选项前面写着门槛，达不到就会失败。</li>
            <li>失败不一定致命，但通常要付出代价。</li>
            <li>幸运能在关键时刻替你补上一点差距。</li>
          </ul>
        </section>

        <section>
          <h3>神权卡</h3>
          <ul>
            <li>
              作弊卡：装填之后，这一次选择不再受门槛限制。代价是固定扣除5点幸运。
            </li>
            <li>
              回溯卡：对选项对应的剧情或数值变化不满意的时候使用，可以把这次选择撤掉，重新挑一个，且一旦进入下一年就无法再回溯，请留意自己的当前生命和负债年数。
            </li>
            <li>两张都是有限的，用之前想清楚。</li>
            <li>灵视达到上限的那天，上帝会把这份权力收回去。</li>
          </ul>
        </section>

        <section>
          <h3>预知</h3>
          <ul>
            <li>
              灵视越高，你能提前看到的选项结果越多，灵视为负也会存在副作用。
            </li>
            <li>看得见，未必走得通。</li>
          </ul>
        </section>

        <section>
          <h3>世界线</h3>
          <ul>
            <li>你知道的，蝴蝶效应，有些选择会把故事带到另一条线上。</li>
            <li>那条线上的你，未必还是现在这个人。</li>
          </ul>
        </section>

        <section>
          <h3>结局</h3>
          <ul>
            <li>人生只有一个结局，但它未必是终点。</li>
            <li>六维、生命、债务，以及更远的东西，都可能成为终点。</li>
          </ul>
        </section>

        <div className="rules-tutorial">
          <p className="rules-quip">这些文字，我看不懂</p>
          <button className="btn btn-primary" onClick={onTutorial}>
            试玩教学关
          </button>
        </div>
      </div>
    </>
  );
}
