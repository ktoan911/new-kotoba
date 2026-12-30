import { lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './features/layout/AppLayout'
import StudyPage from './features/study/StudyPage'

// Heavy screens load on demand to keep the first JS download small (§2).
const DecksPage = lazy(() => import('./features/deck/DecksPage'))
const NoteFormPage = lazy(() => import('./features/deck/NoteFormPage'))
const DeckEditorPage = lazy(() => import('./features/deck/DeckEditorPage'))
const ImportPage = lazy(() => import('./features/import/ImportPage'))
const BrowsePage = lazy(() => import('./features/browse/BrowsePage'))
const StatsPage = lazy(() => import('./features/stats/StatsPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const AboutPage = lazy(() => import('./features/about/AboutPage'))
const PracticePage = lazy(() => import('./features/practice/PracticePage'))
const QuizPage = lazy(() => import('./features/quiz/QuizPage'))
const AssistantPage = lazy(() => import('./features/assistant/AssistantPage'))
const RoadmapPage = lazy(() => import('./features/roadmap/RoadmapPage'))
const LookupPage = lazy(() => import('./features/lookup/LookupPage'))
const WeeklyPage = lazy(() => import('./features/stats/WeeklyPage'))

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<StudyPage />} />
          <Route path="practice" element={<Navigate to="/" replace />} />
          <Route path="lookup" element={<Navigate to="/tra-tu" replace />} />
          <Route path="tra-tu" element={<LookupPage />} />
          <Route path="bao-cao-tuan" element={<WeeklyPage />} />
          <Route path="decks" element={<DecksPage />} />
          <Route path="decks/:id" element={<DecksPage />} />
          <Route path="decks/:id/edit" element={<DeckEditorPage />} />
          <Route path="notes/new" element={<NoteFormPage />} />
          <Route path="notes/:id" element={<NoteFormPage />} />
          <Route path="flashcards" element={<BrowsePage />} />
          <Route path="flashcards/:deckId" element={<BrowsePage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="quiz" element={<QuizPage />} />
          <Route path="luyen" element={<PracticePage />} />
          <Route path="tro-ly" element={<AssistantPage />} />
          <Route path="lo-trinh/:deckId" element={<RoadmapPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
