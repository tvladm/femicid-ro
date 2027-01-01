import { CountrySwitch } from "@/components/ui/CountrySwitch";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { COUNTRIES, type CountryKey } from "@/lib/geography/countries";

interface ArchiveHeaderProps {
  country: CountryKey;
  /** No case of the country was added yet. */
  pending: boolean;
  lastUpdated: string | null;
  hrefs: Readonly<Record<CountryKey, string>>;
  onCountryChange?: (country: CountryKey) => void;
}

/** Country, title and how to read the list. */
export function ArchiveHeader({ country, pending, lastUpdated, hrefs, onCountryChange }: ArchiveHeaderProps) {
  return (
    <>
      <CountrySwitch current={country} hrefs={hrefs} onChange={onCountryChange} />
      <h1 className="title-page mt-6 md:mt-8">Toate cazurile</h1>
      <p className="mt-4 max-w-[39rem] text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">
        {pending ? (
          `Abia începem să adunăm cazurile din ${COUNTRIES[country].name}. Arhiva se va completa treptat.`
        ) : (
          <>
            Fiecare rând este un incident. Titlul deschide articolul original.
            {lastUpdated && (
              <span className="block">
                Actualizat la <time dateTime={lastUpdated}>{formatRomanianDate(lastUpdated)}</time>.
              </span>
            )}
          </>
        )}
      </p>
    </>
  );
}
