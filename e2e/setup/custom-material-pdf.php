<?php
declare(strict_types=1);
require __DIR__ . '/../../vendor/autoload.php';
require __DIR__ . '/../../src/common/libs/ProjectInvoicePdf.php';

use Money\Currency;
use Money\Money;

function check(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}
$eur = new Currency('EUR');
$money = static fn(string $amount): Money => new Money($amount, $eur);
$custom = [
    ['id' => 1, 'name' => 'Podestbelag', 'description' => "Zuschnitt für Bühne\nSchwer entflammbar", 'quantity' => '2.500',
        'unit' => 'm²', 'categoryName' => 'Bühne', 'groupName' => 'Saal', 'note' => 'INTERN-NICHT-EXPORTIEREN',
        'price' => $money('253'), 'discountPrice' => $money('228'), 'discountUnitPrice' => $money('91')],
    ['id' => 2, 'name' => 'Beigabe', 'description' => 'Kostenfreies Zubehör', 'quantity' => '1.000', 'unit' => 'Stück',
        'categoryName' => '', 'groupName' => '', 'note' => 'INTERN-NICHT-EXPORTIEREN',
        'price' => $money('0'), 'discountPrice' => $money('0'), 'discountUnitPrice' => $money('0')],
];
$financials = ['customMaterials' => $custom, 'assetsAssigned' => [], 'assetsAssignedSUB' => [],
    'payments' => ['subTotal' => $money('228'), 'subHire' => ['ledger' => []], 'sales' => ['ledger' => []],
        'staff' => ['ledger' => []], 'received' => ['ledger' => [], 'total' => $money('0')]]];
$input = ['invoiceNumber' => 'RE-TEST', 'invoiceDate' => '2025-06-03', 'serviceStart' => '2025-06-01',
    'invoiceTaxCase' => 'standard', 'invoiceConfirmed' => '1'];
$business = ['instances_name' => 'Bühne GmbH', 'instances_address' => 'Weg 1', 'instances_pdf_vatId' => 'DE123456789'];
$project = ['projectsTypes_config_client' => 1, 'clients_name' => 'Kunde', 'clients_address' => 'Weg 2'];
$invoice = ProjectInvoicePdf::document($input, $business, $project, $financials, true);
check($invoice['errors'] === [], 'Custom-only invoices must reconcile: ' . implode(' / ', $invoice['errors']));
check(count($invoice['rows']) === 2, 'Free positions must remain in the invoice');
check($invoice['rows'][0]['description'] === $custom[0]['description'], 'Description missing from invoice');
check($invoice['rows'][0]['quantityUnit'] === 'm²', 'Quantity unit missing from invoice');
check($invoice['rows'][0]['unit'] === '0,91 €' && $invoice['rows'][0]['total'] === '2,28 €', 'Per-unit discount and fractional quantity must round in cents');
check($invoice['totals']['gross'] === '2,71 €', 'Invoice tax must include custom materials');
check(!str_contains(json_encode($invoice), 'INTERN-NICHT-EXPORTIEREN'), 'Internal notes must never enter invoice JSON');
$financials['customMaterials'][0]['discountPrice'] = $money('227');
check(ProjectInvoicePdf::document($input, $business, $project, $financials, true)['errors'] !== [], 'Inconsistent custom row totals must block issuing');
$hidden = ProjectInvoicePdf::document($input, $business, $project, $financials, false);
check($hidden['rows'] === [] && $hidden['totals'] === null, 'Finance permissions must hide invoice rows');
check(ProjectInvoicePdf::TYPES['returnNote']['id'] === ProjectInvoicePdf::TYPES['deliveryNote']['id'], 'Return note must reuse delivery storage type');
check(ProjectInvoicePdf::TYPES['returnNote']['path'] === ProjectInvoicePdf::TYPES['deliveryNote']['path'], 'Return note must reuse delivery storage path');

$TWIG = new Twig\Environment(new Twig\Loader\FilesystemLoader(__DIR__ . '/../../src'));
require __DIR__ . '/../../src/common/libs/twigExtensions.php';
$template = $TWIG->createTemplate("{% import 'project/pdf.twig' as layout %}{{ layout.materials('Materialliste', [], options, true, custom) }}");
foreach (['quote', 'deliveryNote', 'returnNote', 'invoice'] as $type) {
    $rendered = $template->render(['custom' => $custom, 'options' => ['type' => $type, 'comments' => false,
        'prices' => true, 'discounts' => true, 'checkboxes' => true, 'masses' => true]]);
    check(str_contains($rendered, 'Podestbelag') && str_contains($rendered, 'Beigabe'), "$type must include paid and free materials");
    check(str_contains($rendered, 'Zuschnitt') && str_contains($rendered, 'Kostenfreies'), "$type must always include descriptions");
    check((str_contains($rendered, 'm²') || str_contains($rendered, 'm\\u00B2')) && str_contains($rendered, 'Saal'), "$type must preserve unit and group");
    check(!str_contains($rendered, 'INTERN-NICHT-EXPORTIEREN'), "$type leaked an internal note");
    if (in_array($type, ['deliveryNote', 'returnNote'], true)) check(str_contains($rendered, 'Menge'), "$type must have a quantity column");
}
echo "Custom material PDF checks passed\n";
