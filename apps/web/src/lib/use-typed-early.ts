import { useCallback, type Dispatch, type SetStateAction } from 'react';

/**
 * On a slow phone one types before the page is ready: nothing listens yet,
 * and React starts from its own value. Given as the `ref` of a field whose
 * text it drives, this takes what is already written there.
 */
export function useTypedEarly(setValue: Dispatch<SetStateAction<string>>) {
  return useCallback(
    (field: HTMLInputElement | null) => {
      if (field) setValue(field.value);
    },
    [setValue],
  );
}
