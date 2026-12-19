import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { AuditHistory, historyFields, historyChanges } from './audit-history';

describe('historial legible de operaciones', () => {
  it('presenta categorías, importes, pesos y estados sin mostrar objetos JSON', () => {
    const fields = historyFields({ purchase: { supplierId: 'supplier', status: 'PENDING', lines: [{lineId: 'hidden', categoryCode: 'natural', lengthCm: 50, agreedWeight: 200, pricePerGram: 4}] }, receipt: { voidedAt: null } }, {supplier: 'María', natural: 'Natural'});
    expect(fields.some(f => f.value === 'María')).toBe(true);
    expect(fields.some(f => f.value === 'Pendiente')).toBe(true);
    expect(fields.some(f => f.value === 'Natural')).toBe(true);
    expect(fields.some(f => f.value.endsWith(' g'))).toBe(true);
    expect(fields.some(f => f.value.endsWith(' Bs./g'))).toBe(true);
    expect(fields.some(f => f.value === 'hidden')).toBe(false);
    expect(fields.some(f => f.value === '[object Object]')).toBe(false);
  });
  it('formatea pagos, fechas sin desplazamiento horario y opciones booleanas', () => {
    expect(historyFields({ paymentDate: '2026-11-20', method: 'CASH', acceptedPendingStock: false })).toEqual([
      {label: 'Fecha de pago', value: '20/11/2026'}, {label: 'Método', value: 'Efectivo'}, {label: 'Acepta cabello por recibir', value: 'No'},
    ]);
    expect(historyFields(null)).toEqual([]);
    expect(new AuditHistory().eventLabel('COLLECTION_CORRECTED')).toBe('Cobro corregido');
  });
});

describe('resumen de cambios',()=>{
 it('muestra solo valores modificados, sin repetir recepciones ni campos técnicos',()=>{
  const before={purchase:{supplierId:'s',status:'CONFIRMED',lines:[{lineId:'l',categoryCode:'normal',lengthCm:38,agreedWeight:100,pricePerGram:2}]},receipts:[{id:'technical',items:[{weight:100}]}],request_hash:'secret'};
  const after={...before,purchase:{...before.purchase,lines:[{...before.purchase.lines[0],agreedWeight:80}]}};
  expect(historyChanges(before,after,{normal:'Normal',s:'María'})).toEqual([{label:'Total',before:'200,00 Bs.',after:'160,00 Bs.'},{label:'Normal · 38 cm · Peso acordado',before:'100,00 g',after:'80,00 g'}]);
 });
 it('identifica líneas por ID aunque cambien de orden y resume las altas y bajas',()=>{
  const a={lineId:'a',categoryCode:'normal',lengthCm:38,agreedWeight:100,pricePerGram:2};const b={...a,lineId:'b',categoryCode:'premium'};
  expect(historyChanges({lines:[a,b]},{lines:[b,a]})).toEqual([]);
  const changes=historyChanges({lines:[a]},{lines:[b]});
  expect(changes).toHaveLength(2);expect(changes[0].label).toContain('Quitado');expect(changes[1].label).toContain('Agregado');
 });
 it('resume la fecha real y los pesos de una recepción sin duplicar el acuerdo',()=>{
  const old={purchase:{lines:[{lineId:'a',categoryCode:'normal',lengthCm:38,receivedWeight:50}]},receipt:{effectiveAt:'2026-01-01T10:00:00Z',recordedAt:'technical',items:[{lineId:'a',weight:50}]}};
  const next={purchase:{lines:[{...old.purchase.lines[0],receivedWeight:40}]},receipt:{...old.receipt,items:[{lineId:'a',weight:40}]}};
  const changes=historyChanges(old,next);expect(changes).toHaveLength(1);expect(changes[0].label).toBe('normal · 38 cm · Peso');
 });
});
