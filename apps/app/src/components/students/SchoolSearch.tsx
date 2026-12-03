import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import {
  SCHOOL_NAME_MAX,
  SCHOOL_QUERY_MIN,
  type SchoolSummary,
  type SchoolsApi,
} from '@/features/students/students-api';
import { colors } from '@/theme/tokens';

/**
 * The school, as the form will send it: a catalog school (`schoolId`), a typed name
 * (`schoolName`), or nothing. The two fields are never sent together (M01-R05).
 */
export type SchoolValue =
  | { kind: 'none' }
  | { kind: 'catalog'; id: string; name: string }
  | { kind: 'manual'; name: string };

export const SEARCH_DEBOUNCE_MS = 300;
/** `SCHOOL_SEARCH_LIMIT` in the contract. */
const MAX_RESULTS = 20;

type Search = { query: string; status: 'loading' | 'ready' | 'error'; schools: SchoolSummary[] };

/**
 * `SchoolSearch` (M01 design): searches `GET /v1/schools?q=` from 2 characters, debounced 300 ms.
 * The last row is always "No está en la lista", which turns the field into free text.
 */
export function SchoolSearch({
  value,
  onChange,
  api,
  error,
}: {
  value: SchoolValue;
  onChange: (value: SchoolValue) => void;
  api: SchoolsApi;
  /** Shown under the typed school name (e.g. left empty). */
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search | null>(null);
  const q = query.trim();
  const searching = value.kind === 'none' && q.length >= SCHOOL_QUERY_MIN;

  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearch({ query: q, status: 'loading', schools: [] });
      api.search(q).then(
        (schools) => {
          if (!cancelled) setSearch({ query: q, status: 'ready', schools });
        },
        () => {
          if (!cancelled) setSearch({ query: q, status: 'error', schools: [] });
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, q, searching]);

  // Only show the answer for what is typed now; anything else is still loading.
  const current: Search =
    search?.query === q ? search : { query: q, status: 'loading', schools: [] };

  if (value.kind === 'catalog') {
    return (
      <View className="gap-s1">
        <Text className="text-secondary font-sans-semibold text-text">
          {t('studentForm.school.label')}
        </Text>
        <View className="min-h-tap flex-row items-center gap-s3 rounded-control bg-surface-2 pl-s3">
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={18}
            tintColor={colors.focus}
          />
          <Text className="font-sans flex-1 py-s2 text-body text-text">{value.name}</Text>
          <Button
            variant="text"
            label={t('studentForm.school.change')}
            accessibilityHint={t('studentForm.school.changeHint')}
            onPress={() => {
              setQuery(value.name);
              onChange({ kind: 'none' });
            }}
          />
        </View>
      </View>
    );
  }

  if (value.kind === 'manual') {
    return (
      <View className="gap-s2">
        <TextField
          label={t('studentForm.school.manualLabel')}
          hint={t('studentForm.school.manualHint')}
          error={error}
          value={value.name}
          onChangeText={(name) => onChange({ kind: 'manual', name })}
          maxLength={SCHOOL_NAME_MAX}
          autoCapitalize="words"
        />
        <View className="self-start">
          <Button
            variant="text"
            label={t('studentForm.school.searchAgain')}
            onPress={() => {
              setQuery(value.name);
              onChange({ kind: 'none' });
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <View className="gap-s2">
      <TextField
        label={t('studentForm.school.label')}
        hint={t('studentForm.school.hint')}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="words"
        returnKeyType="search"
      />
      {searching ? (
        <View accessibilityLabel={t('studentForm.school.results')} className="gap-s1">
          {current.status === 'loading' ? (
            <Text
              accessibilityLiveRegion="polite"
              className="font-sans px-s3 text-caption text-text-2"
            >
              {t('studentForm.school.searching')}
            </Text>
          ) : null}
          {current.status === 'error' ? (
            <Notice message={t('studentForm.school.searchError')} />
          ) : null}
          {current.status === 'ready' && current.schools.length === 0 ? (
            <Text
              accessibilityLiveRegion="polite"
              className="font-sans px-s3 text-caption text-text-2"
            >
              {t('studentForm.school.noResults')}
            </Text>
          ) : null}
          {current.schools.slice(0, MAX_RESULTS).map((school) => (
            <ResultRow
              key={school.id}
              label={school.name}
              onPress={() => onChange({ kind: 'catalog', id: school.id, name: school.name })}
            />
          ))}
          <ResultRow
            label={t('studentForm.school.notListed')}
            hint={t('studentForm.school.notListedHint')}
            onPress={() => onChange({ kind: 'manual', name: q })}
          />
        </View>
      ) : null}
    </View>
  );
}

function ResultRow({
  label,
  hint,
  onPress,
}: {
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      className="min-h-tap justify-center rounded-control bg-surface-1 px-s3 py-s2 active:bg-surface-2"
    >
      <Text className="font-sans text-body text-text">{label}</Text>
    </Pressable>
  );
}
