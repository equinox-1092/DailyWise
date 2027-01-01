import { useState } from 'react';
import { DESCRIPTION_MAX, type GeoPoint } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { IconButton } from '@/app/shared/presentation/components/primitives';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { TextRow } from './text-row';
import { PlaceMap } from './place-map/PlaceMap';

/** Dónde se gastó: se escribe, o se elige en el mapa. Al borrar el nombre se olvida también el punto. `row`: dentro de una tarjeta. */
export const PlaceField = ({ label, place, at, receipt, onChange, autoFocus, row }: { label: string; place: string; at: GeoPoint | null; receipt?: string | null; onChange: (patch: { place: string; placeAt: GeoPoint | null }) => void; autoFocus?: boolean; row?: boolean }) => {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const change = (text: string) => onChange({ place: text, placeAt: text === '' ? null : at });
  const pin = <IconButton icon={at ? 'map-marker-check' : 'map-marker-outline'} label={at ? t('Ver o cambiar en el mapa') : t('Elegir en el mapa')} color={c.primary} onPress={() => setOpen(true)} />;
  return (
    <>
      {row ? (
        <TextRow icon="storefront-outline" label={label} value={place} onChangeText={change} maxLength={DESCRIPTION_MAX} right={pin} />
      ) : (
        <TextField label={label} placeholder={t('Metro, la bodega')} value={place} onChangeText={change} maxLength={DESCRIPTION_MAX} autoFocus={autoFocus} right={pin} />
      )}
      {open && (
        <PlaceMap
          name={place}
          at={at}
          receipt={receipt}
          onClose={() => setOpen(false)}
          onPick={(picked, placeAt) => {
            setOpen(false);
            onChange({ place: picked, placeAt });
          }}
        />
      )}
    </>
  );
};
