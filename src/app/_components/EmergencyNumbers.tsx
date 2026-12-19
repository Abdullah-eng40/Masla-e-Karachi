import { getMessages } from "@/messages";

/** The three emergency numbers as tappable tiles (tel: links). Numbers and labels come from the footer texts. */
export default function EmergencyNumbers({ locale }: { locale: string }) {
  const f = getMessages(locale).footer;
  const numbers = [
    { label: f.police, number: "15" },
    { label: f.ambulance, number: "115" },
    { label: f.rescue, number: "1122" },
  ];
  return (
    <ul className="grid grid-cols-3 gap-2.5">
      {numbers.map((item) => (
        <li key={item.number}>
          <a
            href={`tel:${item.number}`}
            className="flex h-full min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-warn/40 bg-bg/60 px-2 py-3 text-center transition-colors duration-200 hover:border-warn hover:bg-warn/10"
          >
            <span className="font-mono text-2xl font-bold text-warn" dir="ltr">
              {item.number}
            </span>
            <span className="text-xs font-medium leading-snug text-ink-2">{item.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
