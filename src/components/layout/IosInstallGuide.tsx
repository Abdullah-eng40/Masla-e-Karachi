import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";

/**
 * Picture-style guide for iPhone: Share, Add to Home Screen, Add. Apple has no install dialog, so these three
 * steps are the only way. Server component: the same markup for every visitor (it is also useful to read on a
 * desktop before picking up the phone).
 */
export default function IosInstallGuide({ locale }: { locale: string }) {
  const t = getMessages(locale).app;
  const steps = [
    { icon: "share-ios" as const, title: t.iosStep1Title, text: t.iosStep1Text },
    { icon: "plus" as const, title: t.iosStep2Title, text: t.iosStep2Text },
    { icon: "check" as const, title: t.iosStep3Title, text: t.iosStep3Text },
  ];
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {steps.map((step, index) => (
        <li key={step.title} className="card-surface flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between">
            <span className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-card)] bg-surface-3 text-ink" aria-hidden="true">
              <Icon name={step.icon} size={28} />
            </span>
            <span className="numeral text-5xl text-ink-3" aria-hidden="true">
              {`0${index + 1}`}
            </span>
          </div>
          <div>
            <h3 className="heading-3 !text-lg text-ink">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
