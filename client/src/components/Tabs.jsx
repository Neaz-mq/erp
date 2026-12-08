import React from 'react';
import { useSearchParams } from 'react-router-dom';

// ?tab=... দিয়ে ট্যাব; পাতা নতুন করে খুললেও একই ট্যাব থাকে।
export default function Tabs({ tabs }) {
  const [params, setParams] = useSearchParams();
  const active = tabs.find((x) => x.key === params.get('tab')) || tabs[0];
  return (
    <>
      <div className="tabs no-print" role="tablist">
        {tabs.map((x) => (
          <button key={x.key} role="tab" aria-selected={x.key === active.key}
            className={x.key === active.key ? 'active' : ''}
            onClick={() => setParams({ tab: x.key })}>{x.label}</button>
        ))}
      </div>
      <div key={active.key}>{active.node}</div>
    </>
  );
}
