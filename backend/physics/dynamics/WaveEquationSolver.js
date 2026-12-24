// WaveEquationSolver.js
// Apply Dirichlet boundary conditions from external stream / holographic edge states
    setBoundaryEdge(edgeData) {
        // Can be mapped to incoming telemetry entropy or boundary node states
        const len = Math.min(edgeData.length, this.gridSize);
        for (let i = 0; i < len; i++) {
            this.current[i] = edgeData[i]; // Top edge binding
        }
    }

    // Apply CFL condition and compute safe time step
    // CFL for 2D wave equation: dt <= 1 / sqrt(2) * dx / c  (with dx=1, c=waveSpeed)
    // We enforce dt <= sqrt(0.5 / c2) where c2 = waveSpeed^2
    computeSafeDt(userDt) {
        const c2 = this.c2;
        const maxStableDt = c2 > 0 ? Math.sqrt(0.5 / c2) : userDt;
        const safeDt = Math.max(0.0, Math.min(userDt, maxStableDt));
        if (userDt > 0 && userDt > maxStableDt * 0.95) {
            // Warn user that dt exceeds CFL stability limit
            // In a real UI, this would console.warn or dispatch an event
            console.warn(
                `[WaveEquationSolver] CFL stability warning: requested dt=${userDt.toFixed(4)} exceeds stable limit dt_max=${maxStableDt.toFixed(4)}. Auto-clamping to dt=${safeDt.toFixed(4)} to prevent blowup.`
            );
        }
        return safeDt;
    }

    // Advance the wave equation by one time step using finite difference method
    step(dt = 0.1) {
        // Compute safe time step via CFL condition
        const safeDt = this.computeSafeDt(dt);
        
        const size = this.gridSize;
        
        for (let y = 1; y < size - 1; y++) {
            for (let x = 1; x < size - 1; x++) {
                const idx = y * size + x;
                
                // Discrete 2D Laplacian operator (spatial second derivatives)
                const laplacian = 
                    this.current[idx - 1] + 
                    this.current[idx + 1] + 
                    this.current[idx - size] + 
                    this.current[idx + size] - 
                    (4.0 * this.current[idx]);

                // Wave equation update rule with damping
                const acceleration = this.c2 * laplacian;
                
                this.next[idx] = (2.0 * this.current[idx] - this.previous[idx] + acceleration * (safeDt * safeDt)) * this.damping;
            }
        }

        // Shift history buffers
        const temp = this.previous;
        this.previous = this.current;
        this.current = this.next;
        this.next = temp;
    }
