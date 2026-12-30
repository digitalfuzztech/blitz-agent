import React from 'react';
import { createRoot } from 'react-dom/client';
import InventoryReveal from './InventoryReveal.jsx';

function App() {
  return (
    <>
      <h1>Package preflight</h1>
      <InventoryReveal quantities={[2, 0, 1]} />
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
