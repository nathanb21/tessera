import { ReactNode } from 'react'
import { TextField, NumberField, TextArea } from '../components/Field'

export interface CoinFormState {
  title: string
  country: string
  year: string
  denomination: string
  mint_mark: string
  composition: string
  grade: string
  notes: string
  image_path: string
}

export function blankCoinForm(): CoinFormState {
  return {
    title: '',
    country: '',
    year: '',
    denomination: '',
    mint_mark: '',
    composition: '',
    grade: '',
    notes: '',
    image_path: ''
  }
}

interface Props {
  value: CoinFormState
  onChange: (next: CoinFormState) => void
  children?: ReactNode
}

export function CoinForm({ value, onChange, children }: Props): JSX.Element {
  function set<K extends keyof CoinFormState>(key: K, v: string): void {
    onChange({ ...value, [key]: v })
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      <TextField
        label="Title"
        placeholder="e.g. 1967 Half Crown"
        value={value.title}
        onChange={(e) => set('title', e.target.value)}
        className="col-span-2"
        required
      />
      <TextField
        label="Country"
        placeholder="United Kingdom"
        value={value.country}
        onChange={(e) => set('country', e.target.value)}
      />
      <NumberField
        label="Year"
        placeholder="1967"
        value={value.year}
        onChange={(e) => set('year', e.target.value)}
      />
      <TextField
        label="Denomination"
        placeholder="Half Crown, 50p…"
        value={value.denomination}
        onChange={(e) => set('denomination', e.target.value)}
      />
      <TextField
        label="Mint mark"
        placeholder="e.g. D, S"
        value={value.mint_mark}
        onChange={(e) => set('mint_mark', e.target.value)}
      />
      <TextField
        label="Composition"
        placeholder="Cupro-Nickel, Silver…"
        value={value.composition}
        onChange={(e) => set('composition', e.target.value)}
      />
      <TextField
        label="Grade"
        placeholder="VF, MS-65…"
        value={value.grade}
        onChange={(e) => set('grade', e.target.value)}
      />
      <TextField
        label="Image URL or path"
        placeholder="https://…"
        value={value.image_path}
        onChange={(e) => set('image_path', e.target.value)}
        className="col-span-2"
      />
      <TextArea
        label="Notes"
        placeholder="Provenance, observations…"
        value={value.notes}
        onChange={(e) => set('notes', e.target.value)}
        className="col-span-2"
      />
      {children}
    </div>
  )
}
