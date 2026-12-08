import React from 'react';
import { useApp } from '../AppContext.jsx';
import Tabs from '../components/Tabs.jsx';
import BudgetPage from './BudgetPage.jsx';
import BillsPage from './BillsPage.jsx';

// Accounts Section: Budget ও Bill ট্যাব
export default function AccountsPage() {
  const { t } = useApp();
  return (
    <Tabs tabs={[
      { key: 'budget', label: t.tabs.budget, node: <BudgetPage /> },
      { key: 'bill', label: t.tabs.bill, node: <BillsPage /> },
    ]} />
  );
}
