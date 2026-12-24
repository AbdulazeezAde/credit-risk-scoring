import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ApiPlayground from './pages/ApiPlayground'
import CaseStudy from './pages/CaseStudy'
import Collections from './pages/Collections'
import DecisionStudio from './pages/DecisionStudio'
import Governance from './pages/Governance'
import StrategyLab from './pages/StrategyLab'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/decision" replace />} />
        <Route path="/decision" element={<DecisionStudio />} />
        <Route path="/strategy" element={<StrategyLab />} />
        <Route path="/collections" element={<Collections />} />
        <Route path="/governance" element={<Governance />} />
        <Route path="/playground" element={<ApiPlayground />} />
        <Route path="/case-study" element={<CaseStudy />} />
        <Route path="*" element={<Navigate to="/decision" replace />} />
      </Route>
    </Routes>
  )
}
