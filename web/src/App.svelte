<script module lang="ts">
    import MyPlans from './pages/MyPlans.svelte';
    import PlanForm from './pages/PlanForm.svelte';
    import PlanDates from './pages/PlanDates.svelte';
    import MyCalendar from './pages/MyCalendar.svelte';
    import Overview from './pages/Overview.svelte';
    import PastPlans from './pages/PastPlans.svelte';
    import Terms from './pages/Terms.svelte';
    import Privacy from './pages/Privacy.svelte';
    import NotFound from './pages/NotFound.svelte';

    export const routes = {
        '/': MyPlans,
        '/g/:guildId': PlanForm,
        '/availability': MyCalendar,
        '/past': PastPlans,
        '/plan/:planId': PlanDates,
        '/plan/:planId/overview': Overview,
        //DMs already sent link to /compare
        '/plan/:planId/compare': Overview,
        '/plan/:planId/edit': PlanForm,
        //Older /mylink replies link to /dates
        '/plan/:planId/dates': PlanForm,
        '/terms': Terms,
        '/privacy': Privacy,
        '*': NotFound
    };
</script>

<script lang="ts">
    import Router from 'svelte-spa-router';
    import SiteHeader from './site/SiteHeader.svelte';

    //A hash route moves the page without telling a screen reader, so focus goes to the new h1
    let arrived = false;
    function toHeading() {
        if (!arrived) {
            arrived = true;
            return;
        }
        const heading = document.querySelector<HTMLElement>('#content h1');
        if (!heading) return;
        heading.tabIndex = -1;
        heading.focus();
    }
</script>

<div class="page">
    <SiteHeader />
    <main id="content" tabindex="-1">
        <Router {routes} onRouteLoaded={toHeading} />
    </main>
    <footer class="site-foot">
        <a href="#/terms">Terms of Service</a>
        <a href="#/privacy">Privacy Policy</a>
    </footer>
</div>
