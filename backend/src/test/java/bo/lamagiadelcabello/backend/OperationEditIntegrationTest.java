package bo.lamagiadelcabello.backend;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OperationEditIntegrationTest {
    EmbeddedPostgres postgres;
    JdbcTemplate db;
    PurchaseRepository purchaseRepo;
    SaleRepository saleRepo;
    PurchaseService purchases;
    SaleService sales;
    SaleInventoryRepository inventory;
    ReportRepository reports;
    BackupService backups;
    RestoreService restores;
    ObjectMapper json = new ObjectMapper();
    UUID admin, supplier;
    final OffsetDateTime base = OffsetDateTime.now(ZoneOffset.ofHours(-4)).minusDays(30)
        .withHour(10).withMinute(0).withSecond(0).withNano(0);

    @BeforeAll void start() throws Exception {
        postgres = EmbeddedPostgres.builder().setPort(0).start();
        var source = postgres.getPostgresDatabase();
        Flyway.configure().dataSource(source).load().migrate();
        db = new JdbcTemplate(source);
        var manager = new JdbcTransactionManager(source);
        var tx = new TransactionTemplate(manager);
        inventory = new SaleInventoryRepository(db);
        var allocation = new StockAllocationService(db, inventory);
        var catalog = new CatalogRepository(db);
        purchaseRepo = new PurchaseRepository(db); saleRepo = new SaleRepository(db);
        purchases = new PurchaseService(purchaseRepo, new SupplierRepository(db), catalog, inventory, allocation, tx, json);
        sales = new SaleService(saleRepo, inventory, catalog, allocation, tx, json);
        reports = new ReportRepository(db);
        backups = new BackupService(db, json, manager);
        restores = new RestoreService(db, json,
            org.springframework.security.crypto.factory.PasswordEncoderFactories.createDelegatingPasswordEncoder(), backups, manager);
    }
    @AfterAll void stop() throws Exception { if (postgres != null) postgres.close(); }
    @BeforeEach void reset() {
        db.execute("TRUNCATE TABLE " + String.join(",", BackupService.sourceTables()) + " RESTART IDENTITY");
        db.update("INSERT INTO hair_category(code,display_name) VALUES ('normal','Normal'),('premium','Premium'),('choco','Choco')");
        db.update("INSERT INTO hair_length(centimeters) VALUES (38),(40),(60)");
        db.update("INSERT INTO backup_settings(id) VALUES (1)"); db.update("INSERT INTO ui_theme(id) VALUES (1)");
        admin = UUID.randomUUID(); supplier = UUID.randomUUID();
        db.update("INSERT INTO app_user(id,username,username_normalized,password_hash,role) VALUES (?,'admin','admin','hash','ADMIN')", admin);
        db.update("INSERT INTO supplier(id,name,phone,city,address) VALUES (?,'Proveedor','70000000','Ciudad','Dirección')", supplier);
    }
    BigDecimal n(String s) { return new BigDecimal(s); }
    OffsetDateTime at(int day) { return base.plusDays(day); }
    void same(String expected, BigDecimal value) { assertEquals(0, n(expected).compareTo(value), expected + " vs " + value); }
    UUID buy(String type, int length, String weight, String price, int day) { return buy(type,length,weight,price,day,true); }
    UUID buy(String type, int length, String weight, String price, int day, boolean receive) {
        return purchases.create(new PurchaseService.CreateInput(UUID.randomUUID(),supplier,at(day).toLocalDate(),
            List.of(new PurchaseService.LineInput(type,length,n(weight),n(price))),receive,receive ? at(day) : null),admin).id();
    }
    UUID sell(String type, int length, String hair, String total, String price, int day) {
        return sales.createImmediate(new SaleService.ImmediateInput(UUID.randomUUID(),"Cliente " + day,at(day).toLocalDate(),
            List.of(new SaleService.LineInput(type,length,n(hair),n(total),n(price))),at(day)),admin).id();
    }
    PurchaseService.EditLineInput pl(UUID id,String type,int length,String weight,String price) {
        return new PurchaseService.EditLineInput(id,type,length,n(weight),n(price));
    }
    SaleService.EditLineInput sl(UUID id,String type,int length,String hair,String total,String price) {
        return new SaleService.EditLineInput(id,type,length,n(hair),n(total),n(price));
    }
    void editPurchase(UUID id, PurchaseService.EditLineInput... lines) {
        purchases.edit(id,new PurchaseService.EditInput(purchases.get(id).version(),supplier,
            purchases.get(id).operationDate(),List.of(lines),"Corrección solicitada"),admin);
    }
    void editSale(UUID id, SaleService.EditLineInput... lines) {
        sales.edit(id,new SaleService.EditInput(sales.get(id).version(),"Cliente corregido",
            sales.get(id).operationDate(),List.of(lines),false,"Corrección solicitada"),admin);
    }
    BigDecimal stock(String type, int length) { return inventory.position(new SaleInventoryRepository.HairType(type,length)).physical(); }
    void verifyBackup() {
        byte[] csv = backups.snapshot().bytes();
        UUID preparation = restores.preview(csv,admin).preparationId();
        restores.preRestoreBackup(preparation,admin); restores.confirmPreRestoreBackup(preparation,admin);
        restores.restore(preparation,csv,"RESTAURAR",admin);
    }

    @Test void completedPurchaseAllowsTypeWeightPriceAddingAndRemovingLines() {
        UUID id=buy("normal",38,"100","2",0); UUID line=purchaseRepo.lines(id).getFirst().id();
        editPurchase(id,pl(line,"premium",60,"200","1.25"),pl(null,"choco",40,"50","2"));
        assertEquals("CONFIRMED",purchases.get(id).status());same("0",stock("normal",38));same("200",stock("premium",60));same("50",stock("choco",40));
        same("350",purchaseRepo.lines(id).stream().map(l->PurchaseService.lineTotal(l.agreedWeight(),l.pricePerGram())).reduce(BigDecimal.ZERO,BigDecimal::add));
        var choco=purchaseRepo.lines(id).stream().filter(l->l.categoryCode().equals("choco")).findFirst().orElseThrow();
        editPurchase(id,pl(choco.id(),"choco",40,"25","3"));
        same("0",stock("premium",60));same("25",stock("choco",40));
        var history=purchaseRepo.history(id).getFirst();assertEquals("Corrección solicitada",history.reason());
        assertTrue(history.oldValuesJson().contains("premium"));assertTrue(history.oldValuesJson().contains("receipts"));
        verifyBackup();
    }

    @Test void completedSaleAllowsAllLineChangesAndReleasesPreviousHair() {
        buy("normal",38,"100","1",0);buy("premium",60,"100","2",0);buy("choco",40,"100","1",0);
        UUID id=sell("normal",38,"40","45","3",1); UUID line=saleRepo.lines(id).getFirst().id();
        editSale(id,sl(line,"premium",60,"50","55","4"),sl(null,"choco",40,"10","12","5"));
        assertEquals("CONFIRMED",sales.get(id).status());same("100",stock("normal",38));same("50",stock("premium",60));same("90",stock("choco",40));
        var choco=saleRepo.lines(id).stream().filter(l->l.categoryCode().equals("choco")).findFirst().orElseThrow();
        editSale(id,sl(choco.id(),"choco",40,"5","6","2"));
        same("100",stock("premium",60));same("95",stock("choco",40));
        same("12",reports.deliveries().getFirst().revenueValue());same("5",reports.deliveries().getFirst().cost());
        assertTrue(saleRepo.history(id).getFirst().oldValuesJson().contains("deliveries"));verifyBackup();
    }

    @Test void purchaseReductionAndPriceCorrectionRecalculateHistoricalCosts() {
        UUID id=buy("normal",38,"100","1",0);sell("normal",38,"60","65","3",1);
        editPurchase(id,pl(purchaseRepo.lines(id).getFirst().id(),"normal",38,"80","2"));
        same("20",stock("normal",38));same("120",reports.deliveries().getFirst().cost());same("195",reports.deliveries().getFirst().revenueValue());verifyBackup();
    }

    @Test void oldPurchaseCannotUseALaterPurchaseToCoverAnEarlierSaleAndRollsBackEverything() {
        UUID id=buy("normal",38,"100","1",0);sell("normal",38,"60","60","3",1);buy("normal",38,"100","2",2);
        long version=purchases.get(id).version();int history=purchaseRepo.history(id).size();
        var error=assertThrows(PurchaseService.PurchaseProblem.class,()->editPurchase(id,pl(purchaseRepo.lines(id).getFirst().id(),"normal",38,"50","7")));
        assertTrue(error.getMessage().contains("descuadre"));assertTrue(error.getMessage().contains("10.00 g"));assertTrue(error.getMessage().contains("Cliente 1"));
        assertEquals(version,purchases.get(id).version());assertEquals(history,purchaseRepo.history(id).size());
        same("100",purchaseRepo.lines(id).getFirst().agreedWeight());same("1",purchaseRepo.lines(id).getFirst().pricePerGram());same("140",stock("normal",38));same("60",reports.deliveries().getFirst().cost());verifyBackup();
    }

    @Test void allocationsCanMoveToOtherPurchasesThatAlreadyExisted() {
        UUID id=buy("normal",38,"100","1",0);buy("normal",38,"100","2",1);sell("normal",38,"80","80","3",2);
        editPurchase(id,pl(purchaseRepo.lines(id).getFirst().id(),"normal",38,"10","1"));
        same("30",stock("normal",38));same("150",reports.deliveries().getFirst().cost());verifyBackup();
    }

    @Test void removingAConsumedPurchaseLineFailsOnlyWhenItLeavesSalesUnbacked() {
        UUID id=buy("normal",38,"100","1",0);sell("normal",38,"60","60","3",1);
        assertThrows(PurchaseService.PurchaseProblem.class,()->editPurchase(id,pl(null,"premium",60,"100","2")));
        same("100",purchaseRepo.lines(id).getFirst().agreedWeight());same("0",stock("premium",60));
        buy("normal",38,"100","1",0);
        editPurchase(id,pl(null,"premium",60,"100","2"));
        same("40",stock("normal",38));same("100",stock("premium",60));verifyBackup();
    }

    @Test void increasingAnOldSaleCannotStealStockFromLaterSales() {
        buy("normal",38,"100","1",0);UUID first=sell("normal",38,"50","55","3",1);sell("normal",38,"30","30","3",2);
        long version=sales.get(first).version();
        var error=assertThrows(SaleService.SaleProblem.class,()->editSale(first,sl(saleRepo.lines(first).getFirst().id(),"normal",38,"80","85","4")));
        assertTrue(error.getMessage().contains("Cliente 2"));assertTrue(error.getMessage().contains("10.00 g"));
        assertEquals(version,sales.get(first).version());same("20",stock("normal",38));same("50",saleRepo.lines(first).getFirst().deliveredWeight());verifyBackup();
    }

    @Test void changingSaleTypeChecksStockAtTheOriginalDeliveryTime() {
        buy("normal",38,"100","1",0);UUID id=sell("normal",38,"30","30","3",1);buy("premium",60,"100","1",2);
        assertThrows(SaleService.SaleProblem.class,()->editSale(id,sl(saleRepo.lines(id).getFirst().id(),"premium",60,"30","30","3")));
        assertEquals("normal",saleRepo.lines(id).getFirst().categoryCode());same("70",stock("normal",38));same("100",stock("premium",60));
    }

    @Test void partialPurchaseCanBeReducedBelowReceivedAndPendingLinesRemainPending() {
        UUID id=buy("normal",38,"100","1",0,false);UUID line=purchaseRepo.lines(id).getFirst().id();
        purchases.receive(id,new PurchaseService.ReceiptInput(UUID.randomUUID(),at(0),List.of(new PurchaseService.ReceiptItemInput(line,n("40")))),admin);
        editPurchase(id,pl(line,"normal",38,"20","1"),pl(null,"premium",60,"10","2"));
        assertEquals("PENDING",purchases.get(id).status());same("20",stock("normal",38));same("0",stock("premium",60));
        var received=purchaseRepo.lines(id).stream().filter(l->l.id().equals(line)).findFirst().orElseThrow();same("20",received.receivedWeight());verifyBackup();
    }

    @Test void partialSaleKeepsRealDeliveryAndReconcilesHairAndFinalWeights() {
        buy("normal",38,"100","1",0);
        UUID id=sales.createReservation(new SaleService.CreateInput(UUID.randomUUID(),"Reserva",at(1).toLocalDate(),
            List.of(new SaleService.LineInput("normal",38,n("100"),n("110"),n("3"))),false),admin).id();
        UUID line=saleRepo.lines(id).getFirst().id();
        sales.deliver(id,new SaleService.DeliveryInput(UUID.randomUUID(),at(1),List.of(new SaleService.DeliveryItemInput(line,n("40"),n("44")))),admin);
        editSale(id,sl(line,"normal",38,"50","50","3"));
        assertEquals("PENDING",sales.get(id).status());same("40",saleRepo.lines(id).getFirst().deliveredFinalWeight());same("60",stock("normal",38));
        editSale(id,sl(line,"normal",38,"30","30","2"));
        assertEquals("CONFIRMED",sales.get(id).status());same("30",saleRepo.lines(id).getFirst().deliveredWeight());same("70",stock("normal",38));verifyBackup();
    }

    @Test void multipleReceiptsAndDeliveriesPreserveTheirChronology() {
        UUID purchase=buy("normal",38,"100","1",0,false);UUID pl=purchaseRepo.lines(purchase).getFirst().id();
        purchases.receive(purchase,new PurchaseService.ReceiptInput(UUID.randomUUID(),at(0),List.of(new PurchaseService.ReceiptItemInput(pl,n("40")))),admin);
        purchases.receive(purchase,new PurchaseService.ReceiptInput(UUID.randomUUID(),at(2),List.of(new PurchaseService.ReceiptItemInput(pl,n("60")))),admin);
        UUID sale=sales.createReservation(new SaleService.CreateInput(UUID.randomUUID(),"Varias entregas",at(1).toLocalDate(),
            List.of(new SaleService.LineInput("normal",38,n("80"),n("88"),n("3"))),false),admin).id();
        UUID sl=saleRepo.lines(sale).getFirst().id();
        sales.deliver(sale,new SaleService.DeliveryInput(UUID.randomUUID(),at(1),List.of(new SaleService.DeliveryItemInput(sl,n("30"),n("33")))),admin);
        sales.deliver(sale,new SaleService.DeliveryInput(UUID.randomUUID(),at(3),List.of(new SaleService.DeliveryItemInput(sl,n("50"),n("55")))),admin);
        editSale(sale,sl(sl,"normal",38,"20","22","3"));
        editPurchase(purchase,pl(pl,"normal",38,"30","1"));
        same("10",stock("normal",38));same("20",saleRepo.deliveryItems(saleRepo.deliveries(sale).getFirst().id()).getFirst().weight());
        assertNotNull(saleRepo.deliveries(sale).getLast().voidedAt());assertNotNull(purchaseRepo.receipts(purchase).getLast().voidedAt());verifyBackup();
    }

    @Test void editsRequireReasonAndCurrentVersionAndDoNotPartiallyWrite() {
        UUID purchase=buy("normal",38,"100","1",0);UUID sale=sell("normal",38,"20","20","3",1);
        var pl=pl(purchaseRepo.lines(purchase).getFirst().id(),"normal",38,"90","2");
        var sl=sl(saleRepo.lines(sale).getFirst().id(),"normal",38,"10","10","4");
        assertThrows(PurchaseService.PurchaseProblem.class,()->purchases.edit(purchase,new PurchaseService.EditInput(purchases.get(purchase).version(),supplier,at(0).toLocalDate(),List.of(pl)," "),admin));
        assertThrows(SaleService.SaleProblem.class,()->sales.edit(sale,new SaleService.EditInput(sales.get(sale).version(),"Cliente",at(1).toLocalDate(),List.of(sl),false,null),admin));
        assertThrows(PurchaseService.PurchaseProblem.class,()->purchases.edit(purchase,new PurchaseService.EditInput(-1L,supplier,at(0).toLocalDate(),List.of(pl),"Motivo"),admin));
        assertThrows(PurchaseService.PurchaseProblem.class,()->purchases.edit(purchase,new PurchaseService.EditInput(0L,supplier,at(0).toLocalDate(),List.of(pl),"Versión anterior"),admin));
        assertThrows(SaleService.SaleProblem.class,()->sales.edit(sale,new SaleService.EditInput(0L,"Cliente",at(1).toLocalDate(),List.of(sl),false,"Versión anterior"),admin));
        same("100",purchaseRepo.lines(purchase).getFirst().agreedWeight());same("20",saleRepo.lines(sale).getFirst().agreedWeight());same("80",stock("normal",38));
    }

    @Test void reducingAPendingPurchaseCannotLeaveReservationsUnbacked() {
        UUID purchase=buy("normal",38,"100","1",0,false);
        sales.createReservation(new SaleService.CreateInput(UUID.randomUUID(),"Reserva pendiente",at(1).toLocalDate(),
            List.of(new SaleService.LineInput("normal",38,n("100"),n("100"),n("3"))),true),admin);
        var error=assertThrows(PurchaseService.PurchaseProblem.class,()->editPurchase(purchase,
            pl(purchaseRepo.lines(purchase).getFirst().id(),"normal",38,"80","1")));
        assertTrue(error.getMessage().contains("reservas"));assertTrue(error.getMessage().contains("20.00"));
        same("100",purchaseRepo.lines(purchase).getFirst().agreedWeight());verifyBackup();
    }

    @Test void operationHeadersCanBeCorrectedWithoutReplacingRealMovementDates() {
        UUID purchase=buy("normal",38,"100","1",0);UUID sale=sell("normal",38,"20","22","3",1);
        UUID newSupplier=UUID.randomUUID();
        db.update("INSERT INTO supplier(id,name,phone,city,address) VALUES (?,'Otro proveedor','70000001','Ciudad','Dirección')",newSupplier);
        var p=purchaseRepo.lines(purchase).getFirst();
        purchases.edit(purchase,new PurchaseService.EditInput(purchases.get(purchase).version(),newSupplier,
            at(-2).toLocalDate(),List.of(pl(p.id(),"normal",38,"100","1")),"Corregir proveedor y fecha"),admin);
        var s=saleRepo.lines(sale).getFirst();
        sales.edit(sale,new SaleService.EditInput(sales.get(sale).version(),"Otro cliente",at(-1).toLocalDate(),
            List.of(sl(s.id(),"normal",38,"20","22","3")),false,"Corregir cliente y fecha"),admin);
        assertEquals(newSupplier,purchases.get(purchase).supplierId());assertEquals(at(-2).toLocalDate(),purchases.get(purchase).operationDate());
        assertEquals("Otro cliente",sales.get(sale).customerName());assertEquals(at(-1).toLocalDate(),sales.get(sale).operationDate());
        assertEquals(at(0).toInstant(),purchaseRepo.receipts(purchase).getFirst().effectiveAt());
        assertEquals(at(1).toInstant(),saleRepo.deliveries(sale).getFirst().effectiveAt());verifyBackup();
    }

    @Test void apiExposesOnlyOperationValuesAndPaymentRoutesAreRemoved() throws Exception {
        UUID purchase=buy("normal",38,"100","1",0);UUID sale=sell("normal",38,"20","22","3",1);
        MockMvc mvc=standaloneSetup(new PurchaseController(purchases,purchaseRepo,json),new SaleController(sales,saleRepo,json)).build();
        for(String path:List.of("/api/purchases/"+purchase,"/api/sales/"+sale)) {
            mvc.perform(get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.payments").doesNotExist())
                .andExpect(jsonPath("$.summary.paidTotal").doesNotExist()).andExpect(jsonPath("$.summary.balance").doesNotExist());
            mvc.perform(post(path+"/payments").contentType("application/json").content("{}")).andExpect(status().isNotFound());
            mvc.perform(put(path+"/payments/"+UUID.randomUUID()).contentType("application/json").content("{}")).andExpect(status().isNotFound());
        }
        assertEquals(0,db.queryForObject("SELECT count(*) FROM purchase_payment",Integer.class));assertEquals(0,db.queryForObject("SELECT count(*) FROM sale_payment",Integer.class));
    }
}
