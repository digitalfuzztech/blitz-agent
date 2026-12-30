import React, { useState } from 'react';
import { countStock } from './inventory.ts';

export default function InventoryReveal({ quantities }) {
  const [shown, setShown] = useState(false);

  return (
    <>
      <button id="show" onClick={() => setShown(true)}>Show inventory</button>
      {shown && <p id="count">{countStock(quantities)} stocked products</p>}
    </>
  );
}
