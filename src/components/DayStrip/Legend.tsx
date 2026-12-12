import './DayStrip.less';

export function Legend() {
  return (
    <div class="legend">
      <span>
        <i class="sw out" />
        Відключення
      </span>
      <span>
        <i class="sw added" />
        Додано
      </span>
      <span>
        <i class="sw removed" />
        Скасовано
      </span>
    </div>
  );
}
