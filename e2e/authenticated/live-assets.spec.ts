import {test, expect} from '../tenants';
import {cacheCdn} from '../cdn';

const liveAssets = /\/project\/(?:operations\.css|cues\.css|operations-sync\.js|attendance\.js|material-operations\.js|live-operations\.js|cuePlanning\.js|cueLive\.js)(?:\?.*)?$/;

test('an update bypasses cached live scripts and styles and keeps material inside its active view', async ({page,asA,tenants}, info) => {
    await page.context().addCookies((await asA.request.storageState()).cookies);
    await cacheCdn(page.context());
    const stale: string[] = [], fresh: string[] = [], errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(liveAssets, async route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('v')) {
            fresh.push(url.href);
            return route.continue();
        }
        stale.push(url.pathname);
        // This is the incompatible read observed in the production browser's cached material script.
        if (url.pathname.endsWith('/material-operations.js')) return route.fulfill({contentType:'application/javascript',body:'document.getElementById("material-fast").checked;'});
        return route.continue();
    });
    await page.goto('/project/?id='+tenants.a.projectId+'#details-view');
    expect(stale).toEqual([]);
    expect(new Set(fresh.map(url => new URL(url).pathname)).size).toBe(8);
    const versions = new Set(fresh.map(url => new URL(url).searchParams.get('v')));
    expect(versions.size).toBe(1);
    expect([...versions][0]).toMatch(/^[a-f0-9]{16,64}$/);
    await expect(page.locator('#material-operations')).toBeHidden();
    await page.locator('#nav-bar a[href="#live-view"]').click();
    await page.locator('.live-nav [data-live-panel="material"]').click();
    await expect(page.locator('#material-operations')).toBeVisible();
    await expect(page.locator('#material-list .material-group').first()).toBeVisible();
    await page.locator('#material-destination').selectOption(String(tenants.a.assignmentStatusId));
    await page.locator('#material-operations').screenshot({path:info.outputPath('material-after-cached-update.png')});
    await page.locator('#nav-bar a[href="#details-view"]').click();
    await expect(page.locator('#material-operations')).toBeHidden();
    await page.reload();
    expect(stale).toEqual([]);
    expect(new Set(fresh.map(url => new URL(url).searchParams.get('v')))).toEqual(versions);
    expect(errors).toEqual([]);
});

test('a failed material script cannot leak its placeholder beneath other project tabs', async ({page,asA,tenants}) => {
    await page.context().addCookies((await asA.request.storageState()).cookies);
    await cacheCdn(page.context());
    await page.route(/\/project\/material-operations\.js(?:\?.*)?$/, route => route.abort('failed'));
    await page.goto('/project/?id='+tenants.a.projectId+'#details-view');
    await expect(page.locator('#material-operations')).toBeHidden();
    await page.locator('#nav-bar a[href="#log-view"]').click();
    await expect(page.locator('#material-operations')).toBeHidden();
    await page.locator('#nav-bar a[href="#live-view"]').click();
    await page.locator('.live-nav [data-live-panel="material"]').click();
    await expect(page.locator('#live-material')).toContainText('konnte nicht geladen werden');
    await expect(page.locator('#material-operations')).toBeHidden();
});
