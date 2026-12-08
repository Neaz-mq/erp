import React from 'react';
import { useApp } from '../AppContext.jsx';
import DataPage from '../components/DataPage.jsx';
import Tabs from '../components/Tabs.jsx';

// Estimate Section: শুধু Data Entry ও Search (ক্লায়েন্টের নির্দেশ), কোনো Calculation নেই।
export default function EstimatePage() {
  const { t } = useApp();
  return (
    <Tabs tabs={[
      { key: 'estimates', label: t.tabs.estimates, node: <DataPage name="estimates" /> },
      { key: 'tenders', label: t.tabs.tenders, node: <DataPage name="tenders" /> },
    ]} />
  );
}
