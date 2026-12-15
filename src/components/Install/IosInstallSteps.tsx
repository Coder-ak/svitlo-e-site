import './Install.less';

/** "Tap Share, then Add to Home Screen" instruction, with the Share icon. */
export function IosInstallSteps() {
  return (
    <>
      Натисніть{' '}
      <svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 16V3m0 0-5 5m5-5 5 5M5 13v7h14v-7" />
      </svg>{' '}
      «Поділитись», потім «На початковий екран».
    </>
  );
}
