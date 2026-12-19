import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiClient } from '../../data/api-client';
import { AuthSession } from '../../data/auth-session';
import { ConnectedBranches } from './connected-branches';
afterEach(()=>TestBed.resetTestingModule());
function setup(){
 const api={write:vi.fn().mockResolvedValue({id:'sale'})};
 TestBed.configureTestingModule({providers:[{provide:ApiClient,useValue:api},{provide:AuthSession,useValue:{account:signal({role:'ADMIN'})}}]});
 const component=TestBed.runInInjectionContext(()=>new ConnectedBranches());
 vi.spyOn(component,'refresh').mockResolvedValue();return {component,api};
}
it('calcula el total por kilo y envía la tarifa acordada, sin un total manual',async()=>{
 const {component,api}=setup();component.begin('sale');component.parts=[{lotId:'one',weight:150},{lotId:'two',weight:100}];component.pricePerKg=12000;
 expect(component.saleAmount).toBe(3000);await component.save();
 expect(api.write).toHaveBeenCalledWith('POST',expect.stringContaining('/sales'),expect.objectContaining({pricePerKg:12000}));
 expect(api.write.mock.calls[0][2]).not.toHaveProperty('amount');
});
it('ofrece diez colores y permite elegirlos al crear y editar',async()=>{
 const {component,api}=setup();expect(new Set(component.colors.map(c=>c[1])).size).toBe(10);
 component.begin('branch','branch');component.color='#9333ea';component.reason='Cambio de color';await component.save();
 expect(api.write).toHaveBeenCalledWith('PUT','/api/branches/branch',expect.objectContaining({color:'#9333ea',reason:'Cambio de color'}));
});
it('permite elegir el color desde una muestra con nombre y marca de selección',async()=>{
 const {component,api}=setup();Object.assign(api,{get:vi.fn().mockResolvedValue([])});
 const fixture=TestBed.createComponent(ConnectedBranches);fixture.detectChanges();await fixture.whenStable();
 fixture.componentInstance.begin('branch');fixture.detectChanges();await fixture.whenStable();
 const options=Array.from(fixture.nativeElement.querySelectorAll('.branch-color-option') as NodeListOf<HTMLLabelElement>);
 expect(options).toHaveLength(10);options.find(x=>x.textContent?.includes('Rojo'))!.click();await fixture.whenStable();
 expect(fixture.componentInstance.color).toBe('#dc2626');
 expect(fixture.nativeElement.querySelectorAll('input[type="radio"]:checked')).toHaveLength(1);
});
it('conserva la última sucursal solicitada y permite volver al listado durante la carga',async()=>{
 const {component,api}=setup();const pending=new Map<string,(value:unknown)=>void>();
 Object.assign(api,{get:vi.fn((path:string)=>new Promise(resolve=>pending.set(path,resolve)))});
 vi.spyOn(component,'loadReport').mockResolvedValue();
 const first=component.open('a'),second=component.open('b');
 pending.get('/api/branches/b')!({branch:{id:'b'},lots:[],sales:[],owners:[],history:[]});await second;
 pending.get('/api/branches/a')!({branch:{id:'a'},lots:[],sales:[],owners:[],history:[]});await first;
 expect(component.detail()?.branch.id).toBe('b');
 const third=component.open('c');component.showAll();
 pending.get('/api/branches/c')!({branch:{id:'c'},lots:[],sales:[],owners:[],history:[]});await third;
 expect(component.detail()).toBeNull();expect(component.navigating()).toBe(false);
});
