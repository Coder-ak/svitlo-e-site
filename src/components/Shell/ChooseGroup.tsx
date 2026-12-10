import './Shell.less';

/** Shown on data screens while "Інший район" is selected but no group has been picked yet. */
export function ChooseGroup() {
  return (
    <section class="card error-card">
      <h2>Оберіть групу</h2>
      <div class="m">Для іншого району потрібна ваша група відключень. Оберіть її в налаштуваннях.</div>
      <a class="btn-primary" href="/settings">
        Відкрити налаштування
      </a>
    </section>
  );
}
