import { lineValue, sumMoney } from '../../data/money';
import { DatePipe } from '@angular/common';
import { Component, Input } from '@angular/core';

export type AuditEvent = { id: number; changedAt: string; eventType: string; reason: string | null; actorName?: string; oldValues: unknown; newValues: unknown };
export type HistoryField = { label: string; value: string };
const labels: Record<string, string> = {
  color: 'Color', pricePerKg: 'Precio acordado por kilo', branch: 'Sucursal', name: 'Nombre', active: 'Activa', ownerName: 'Dueño', kind: 'Movimiento', label: 'Identificación', seller: 'Comprado a', note: 'Detalle', originalWeight: 'Peso original', remainingWeight: 'Peso disponible', originalCost: 'Costo original', remainingCost: 'Costo disponible', cost: 'Costo', adminShare: 'Utilidad del administrador', ownerShare: 'Utilidad del dueño', sources: 'Origen', items: 'Porciones',
  supplierId: 'Proveedor', supplierName: 'Proveedor', customerName: 'Cliente', operationDate: 'Fecha de operación',
  acceptedPendingStock: 'Acepta cabello por recibir', deliveredFinalWeight: 'Peso entregado con ligas', consumedLots: 'Lotes utilizados', costPerGram: 'Costo por gramo', receivedAt: 'Fecha de recepción del lote',
  status: 'Estado', lines: 'Cabellos', categoryCode: 'Categoría', categoryName: 'Categoría', lengthCm: 'Longitud',
  agreedWeight: 'Peso acordado', receivedWeight: 'Peso recibido', deliveredWeight: 'Peso entregado',
  finalWeight: 'Peso con ligas', agreedFinalWeight: 'Peso acordado con ligas', weight: 'Peso', pricePerGram: 'Precio por gramo',
  purchase: 'Compra', sale: 'Venta', receipt: 'Recepción', delivery: 'Entrega', receipts: 'Recepciones', deliveries: 'Entregas',
  effectiveAt: 'Fecha efectiva', recordedAt: 'Fecha de registro', voidedAt: 'Anulación', payment: 'Pago o cobro',
  paymentDate: 'Fecha de pago', amount: 'Importe', method: 'Método', reference: 'Referencia',
  payableTotal: 'Total a pagar', paidTotal: 'Total pagado', balance: 'Saldo', agreedTotal: 'Total acordado',
  receivedValue: 'Valor recibido', deliveredValue: 'Valor entregado', total: 'Total',
};
const values: Record<string, string> = { PENDING: 'Pendiente', CONFIRMED: 'Confirmado', CANCELED: 'Anulado', CASH: 'Efectivo', QR: 'QR', TRANSFER: 'Transferencia', OTHER: 'Otro', CAPITAL: 'Aporte de capital', ADVANCE: 'Anticipo', EXPENSE: 'Gasto', ADVANCE_RETURN: 'Devolución de anticipo', ADMIN_PROFIT: 'Entrega al administrador', OWNER_WITHDRAWAL: 'Retiro del dueño', PURCHASE: 'Compra', SALE: 'Venta', MIX: 'Mezcla' };
const events: Record<string, string> = {
  OWNER_REMOVED: 'Dueño eliminado de la sucursal',
  BRANCH_CREATED: 'Sucursal creada', BRANCH_UPDATED: 'Sucursal modificada', OWNER_ASSIGNED: 'Dueño reasignado', HEAD_PURCHASED: 'Cabeza comprada', HEADS_MIXED: 'Mezcla registrada', HEAD_SOLD: 'Venta de cabello', CASH_RECORDED: 'Movimiento de dinero', DELIVERY_CONFIRMED: 'Dinero recibido por el administrador', MOVEMENT_VOIDED: 'Movimiento anulado', MIX_VOIDED: 'Mezcla anulada',
  PURCHASE_CREATED: 'Compra registrada', PURCHASE_UPDATED: 'Compra modificada', PURCHASE_CANCELED: 'Compra anulada',
  SALE_CREATED: 'Venta registrada', SALE_UPDATED: 'Venta modificada', SALE_CANCELED: 'Venta anulada',
  RECEIPT_RECORDED: 'Recepción registrada', RECEIPT_CORRECTED: 'Recepción corregida', RECEIPT_VOIDED: 'Recepción anulada',
  DELIVERY_RECORDED: 'Entrega registrada', DELIVERY_CORRECTED: 'Entrega corregida', DELIVERY_VOIDED: 'Entrega anulada',
  PAYMENT_RECORDED: 'Pago registrado', PAYMENT_CORRECTED: 'Pago corregido', PAYMENT_VOIDED: 'Pago anulado',
  COLLECTION_RECORDED: 'Cobro registrado', COLLECTION_CORRECTED: 'Cobro corregido', COLLECTION_VOIDED: 'Cobro anulado',
};
export function historyFields(value: unknown, names: Record<string, string> = {}, prefix = ''): HistoryField[] {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, raw]) => {
    if (key === 'id' || key.endsWith('Id') && key !== 'supplierId' || key === 'version') return [];
    const label = [prefix, labels[key] ?? key.replace(/([A-Z])/g, ' $1')].filter(Boolean).join(' · ');
    if (Array.isArray(raw)) return raw.flatMap((item, index) => historyFields(item, names, `${label} ${index + 1}`));
    if (raw && typeof raw === 'object') return historyFields(raw, names, label);
    let formatted = raw === null ? '—' : names[String(raw)] ?? values[String(raw)] ?? String(raw || '—');
    if (typeof raw === 'boolean') formatted = raw ? 'Sí' : 'No';
    if (typeof raw === 'number') {
      formatted = new Intl.NumberFormat('es-BO', { minimumFractionDigits: key === 'lengthCm' ? 0 : 2, maximumFractionDigits: 2 }).format(raw);
      formatted += key === 'lengthCm' ? ' cm' : /weight/i.test(key) ? ' g' : /amount|total|balance|value|price|cost/i.test(key) ? (key.endsWith('PerGram') ? ' Bs./g' : ' Bs.') : '';
    } else if (typeof raw === 'string' && /^\d{4}-\d\d-\d\d/.test(raw)) {
      formatted = raw.length === 10 ? raw.split('-').reverse().join('/') : new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' }).format(new Date(raw));
    }
    return [{ label, value: formatted }];
  });
}
export type HistoryChange = {label: string; before: string; after: string};
type Data = Record<string, unknown>;
const object = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {};
const list = (v: unknown): Data[] => Array.isArray(v) ? v.map(object) : [];
export function historyChanges(oldValue: unknown, newValue: unknown, names: Record<string,string> = {}): HistoryChange[] {
  const oldRoot=object(oldValue),newRoot=object(newValue);
  const unwrap=(v:Data):Data => object(v['purchase'] ?? v['sale'] ?? v['branch'] ?? v);
  const old=unwrap(oldRoot), next=unwrap(newRoot), result:HistoryChange[]=[];
  const format=(key:string,value:unknown):string => {
    if(value===undefined || value===null)return '—';
    if(key.endsWith('Id'))return names[String(value)] ?? 'Proveedor';
    const numeric=['lengthCm','agreedWeight','receivedWeight','deliveredWeight','finalWeight','weight','pricePerGram','pricePerKg','amount','cost','originalWeight','originalCost','adminShare','ownerShare'];
    if(numeric.includes(key) && typeof value==='string' && value.trim()!=='' && Number.isFinite(Number(value)))value=Number(value);
    const field=historyFields({[key]:value},names)[0];
    return (field?.value ?? '—')+(key==='pricePerKg'?' /kg':'');
  };
  const compare=(a:Data,b:Data,keys:string[],prefix='') => {
    for(const key of keys){
      if(a[key]===b[key] || (a[key]==null && b[key]==null))continue;
      if(a[key]!=null && b[key]!=null && String(a[key])===String(b[key]))continue;
      const before=format(key,a[key]),after=format(key,b[key]);
      if(before!==after)result.push({label:prefix+(labels[key]??key),before,after});
    }
  };
  compare(old,next,['supplierId','supplierName','customerName','operationDate','status','name','active','ownerName','color','label','seller','weight','amount','pricePerKg','cost','originalWeight','originalCost']);
  const movementOld=object(oldRoot['receipt']??oldRoot['delivery']),movementNew=object(newRoot['receipt']??newRoot['delivery']);
  const hasMovement=Object.keys(movementOld).length>0 || Object.keys(movementNew).length>0;
  const total=(data:Data):number|undefined => {
    const lines=list(data['lines']);
    if(!lines.length || lines.some(l=>l['pricePerGram']==null || (l['finalWeight']??l['agreedWeight'])==null))return undefined;
    return sumMoney(lines.map(l=>lineValue(Number(l['finalWeight']??l['agreedWeight']),Number(l['pricePerGram']))));
  };
  compare({total:total(old)},{total:total(next)},['total']);
  const a=list(hasMovement?movementOld['items']:old['lines']);
  const b=list(hasMovement?movementNew['items']:next['lines']);
  const identity=(line:Data,index:number) => String(line['lineId']??line['id']??index);
  const beforeLines=new Map(a.map((line,i)=>[identity(line,i),line]));
  const afterLines=new Map(b.map((line,i)=>[identity(line,i),line]));
  const allLines=[...list(old['lines']),...list(next['lines'])];
  const title=(line:Data,id:string):string => {
    const meta=allLines.find(x=>String(x['lineId']??x['id'])===id)??line;
    return [names[String(meta['categoryCode'])]??meta['categoryName']??meta['categoryCode']??'Cabello',meta['lengthCm']?String(meta['lengthCm'])+' cm':''].filter(Boolean).join(' · ');
  };
  const summary=(line:Data):string => ['agreedWeight' in line?format('agreedWeight',line['agreedWeight']):format('weight',line['weight']),line['pricePerGram']!=null?format('pricePerGram',line['pricePerGram']):''].filter(Boolean).join(' · ');
  for(const id of new Set([...beforeLines.keys(),...afterLines.keys()])){
    const previous=beforeLines.get(id),current=afterLines.get(id);
    if(!previous || !current){const line=current??previous!;result.push({label:title(line,id)+(current?' · Agregado':' · Quitado'),before:previous?summary(previous):'—',after:current?summary(current):'—'});continue;}
    compare(previous,current,hasMovement?['weight','finalWeight']:['categoryCode','lengthCm','agreedWeight','finalWeight','pricePerGram','receivedWeight','deliveredWeight'],title(previous,id)+' · ');
  }
  if(hasMovement)compare(movementOld,movementNew,['effectiveAt','voidedAt']);
  return result;
}
@Component({
  selector: 'app-audit-history', standalone: true, imports: [DatePipe],
  template: `
    <details class="audit-history"><summary>Historial de cambios ({{ entries.length }})</summary>
      <ol>@for (entry of entries.slice(0, shown); track entry.id) {
        <li><header><strong>{{ eventLabel(entry.eventType) }}</strong><time>{{ entry.changedAt | date:'dd/MM/yyyy HH:mm':'-0400':'es-BO' }}</time></header>
          @if (entry.actorName) { <p>Registrado por {{ entry.actorName }}</p> }
          @if (entry.reason) { <p class="audit-reason">Motivo: {{ entry.reason }}</p> }
          @let changes = changesFor(entry);
          <ul class="audit-changes">@for(change of changes.slice(0, 6);track $index){<li><span>{{ change.label }}</span><div><del>{{ change.before }}</del><span class="audit-arrow" aria-label="cambió a">→</span><strong>{{ change.after }}</strong></div></li>}</ul>
          @if(changes.length>6){<details class="audit-more"><summary>Otros {{ changes.length-6 }} cambios</summary><ul class="audit-changes">@for(change of changes.slice(6);track $index){<li><span>{{ change.label }}</span><div><del>{{ change.before }}</del><span class="audit-arrow" aria-label="cambió a">→</span><strong>{{ change.after }}</strong></div></li>}</ul></details>}
          @if(!changes.length){<p class="audit-empty">{{ entry.reason ? 'Cambio registrado.' : 'Registro guardado.' }}</p>}

        </li>
      } @empty { <li>No hay cambios registrados.</li> }</ol>
    @if(entries.length>shown){<button type="button" class="audit-load" (click)="shown=shown+5">Ver más registros</button>}</details>`,
  styleUrl: './audit-history.css',
})
export class AuditHistory {
  @Input() entries: AuditEvent[] = [];
  @Input() names: Record<string, string> = {};
  shown = 5;
  changesFor(entry: AuditEvent):HistoryChange[]{ return historyChanges(entry.oldValues,entry.newValues,this.names); }
  fields(value: unknown): HistoryField[] { return historyFields(value, this.names); }
  eventLabel(value: string): string { return events[value] ?? value.replaceAll('_', ' ').toLocaleLowerCase('es-BO'); }
}
