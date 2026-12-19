import '@angular/compiler';
import { registerLocaleData } from '@angular/common';
import localeEsBo from '@angular/common/locales/es-BO';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../data/api-client';
import { AuthSession } from '../../data/auth-session';
import { PurchaseDetail } from '../../data/purchase-api';
import { SaleDetail } from '../../data/sale-api';
import { ConnectedPurchases } from './connected-purchases';
import { ConnectedSales } from './connected-sales';

registerLocaleData(localeEsBo);
const summary = {
  id: 'operation', supplierId: 'supplier', supplierName: 'Proveedor', customerName: 'Cliente',
  operationDate: '2026-01-01', status: 'CONFIRMED' as const, createdAt: '2026-01-01T10:00:00Z',
  updatedAt: null, confirmedAt: '2026-01-01T10:00:00Z', canceledAt: null, version: 2,
  agreedWeight: 100, receivedWeight: 100, deliveredWeight: 100, finalWeight: 105,
  deliveredFinalWeight: 105, agreedTotal: 200, receivedValue: 200, deliveredValue: 200,
  acceptedPendingStock: false,
};
const line = {
  id: 'line', categoryCode: 'normal', categoryName: 'Normal', lengthCm: 38,
  agreedWeight: 100, receivedWeight: 100, deliveredWeight: 100, remainingWeight: 0,
  finalWeight: 105, deliveredFinalWeight: 105, remainingFinalWeight: 0,
  pricePerGram: 2, agreedTotal: 200, receivedValue: 200, deliveredValue: 200,
};
const purchase: PurchaseDetail = { summary, lines: [line], receipts: [], history: [] };
const sale: SaleDetail = { summary, lines: [line], deliveries: [], history: [] };

afterEach(() => TestBed.resetTestingModule());
for (const kind of ['purchases', 'sales'] as const) {
  describe(`edición de ${kind}`, () => {
    async function setup(role = 'ADMIN') {
      const detail = kind === 'purchases' ? purchase : sale;
      const api = {
        get: vi.fn(async (path: string) => {
          if (path.endsWith('/operation')) return detail;
          if (path === '/api/catalog/categories') return [{code: 'normal', displayName: 'Normal'}, {code: 'premium', displayName: 'Premium'}];
          if (path === '/api/catalog/lengths') return [{centimeters: 38}, {centimeters: 60}];
          if (path === '/api/suppliers') return [{id: 'supplier', name: 'Proveedor'}];
          return [detail.summary];
        }),
        write: vi.fn().mockResolvedValue(detail),
      };
      TestBed.configureTestingModule({providers: [
        {provide: ApiClient, useValue: api},
        {provide: AuthSession, useValue: {account: signal({role})}},
      ]});
      const fixture = kind === 'purchases' ? TestBed.createComponent(ConnectedPurchases) : TestBed.createComponent(ConnectedSales);
      fixture.detectChanges(); await fixture.whenStable();
      return {fixture, component: fixture.componentInstance, api};
    }
    it('habilita tipos, cantidades y agregar/quitar líneas en registros completados', async () => {
      const {fixture, component} = await setup();
      await component.openEdit('operation'); fixture.detectChanges(); await fixture.whenStable();
      const fields = fixture.nativeElement.querySelectorAll('.operation-line .field-input') as NodeListOf<HTMLInputElement>;
      expect(fields).toHaveLength(kind === 'sales' ? 5 : 4);
      for (const field of fields) expect(field.disabled).toBe(false);
      const add = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(b => b.textContent?.includes('Agregar cabello'))!;
      expect(add.disabled).toBe(false); add.click(); fixture.detectChanges();
      expect(component.lines).toHaveLength(2);
      const remove = fixture.nativeElement.querySelector('[aria-label="Quitar cabello 1"]') as HTMLButtonElement;
      expect(remove).not.toBeNull(); remove.click(); fixture.detectChanges();
      expect(component.lines).toHaveLength(1); expect(component.lines[0].id).toBeUndefined();
    });
    it('exige motivo y muestra descuadres sin cerrar ni perder el formulario', async () => {
      const {fixture, component, api} = await setup();
      await component.openEdit('operation');
      component.lines[0].weight = 80;
      await component.save(); expect(api.write).not.toHaveBeenCalled(); expect(component.formError()).toContain('motivo');
      component.editReason = 'Corregir el peso';
      api.write.mockRejectedValueOnce(new HttpErrorResponse({status: 409, error: {error: 'El cambio produciría un descuadre: faltan 10 g.'}}));
      await component.save(); fixture.detectChanges();
      expect(component.formOpen()).toBe(true); expect(component.lines[0].weight).toBe(80);
      expect(fixture.nativeElement.textContent).toContain('faltan 10 g');
      await component.save();
      expect(api.write).toHaveBeenLastCalledWith('PUT', `/api/${kind}/operation`, expect.objectContaining({reason: 'Corregir el peso', expectedVersion: 2}));
      expect(component.formOpen()).toBe(false);
    });
    it('muestra el detalle sin formularios de pagos y no ofrece editar al empleado', async () => {
      const {fixture, component, api} = await setup('EMPLOYEE');
      await component.openDetail('operation'); fixture.detectChanges(); await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('.operation-payments')).toBeNull();
      expect(fixture.nativeElement.querySelector('.detail-actions')).toBeNull();
      await component.save(); expect(api.write).not.toHaveBeenCalled();
    });
  });
}
