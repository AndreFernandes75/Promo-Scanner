async function Home() {
    let effectCb;
    function useEffect(cb) { effectCb = cb; }

    useEffect(() => {
        runSilentSync().catch(console.error);
    });

    const runSilentSync = async () => {
        console.log("runSilentSync running");
        await fetchOfflineDictionary();
        console.log("runSilentSync done");
    };

    const fetchOfflineDictionary = async () => {
        console.log("fetchOfflineDictionary executed");
    };

    // simulate render finish
    effectCb();
}

Home();
