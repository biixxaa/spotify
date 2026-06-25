let audioCtx = null;
let analyser = null;
let sourceNode = null;
let canvas = null;
let ctx = null;
let animationFrameId = null;

export const visualizer = {
  init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },

  resize() {
    if (canvas) {
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;
    }
  },

  start(player) {
    const source = player.getActiveSource();
    const audioEl = player.getAudioElement();

    if (source === 'local-audio' && audioEl) {
      this.setupWebAudio(audioEl);
    }

    this.stopAnimation();
    this.animate(player);
  },

  setupWebAudio(audioEl) {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128; // 64 frequency bars
        
        // Connect the element. Wrap in try-catch in case it's already connected
        try {
          sourceNode = audioCtx.createMediaElementSource(audioEl);
          sourceNode.connect(analyser);
          analyser.connect(audioCtx.destination);
        } catch (err) {
          // Source already connected, ignore
          console.log('Audio source node already created/connected.');
        }
      }
      
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
    } catch (e) {
      console.warn('Web Audio API not supported or failed to initialize:', e);
    }
  },

  stopAnimation() {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
  },

  animate(player) {
    const draw = () => {
      animationFrameId = requestAnimationFrame(draw);
      
      if (!canvas || !ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      
      // Clear with motion blur trail
      const isLightTheme = document.body.classList.contains('light-theme');
      ctx.fillStyle = isLightTheme ? 'rgba(255, 252, 239, 0.15)' : 'rgba(6, 4, 10, 0.15)';
      ctx.fillRect(0, 0, width, height);

      const isPlaying = player.isPlaying();
      const activeSource = player.getActiveSource();
      const volume = player.getVolume();

      if (activeSource === 'local-audio' && analyser) {
        // --- REAL WEB AUDIO VISUALIZATION ---
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(dataArray);

        const barWidth = (width / bufferLength) * 1.2;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          // Adjust height based on volume and data values
          const val = dataArray[i];
          const percent = val / 255;
          const barHeight = percent * (height * 0.75);

          // Colorful cyber theme gradient
          const hue = (i / bufferLength) * 260 + 240; // Violet to Magenta to Cyan
          ctx.fillStyle = `hsla(${hue}, 85%, 60%, 0.8)`;
          
          // Glow effect for playing tracks
          if (isPlaying && percent > 0.1) {
            ctx.shadowBlur = 12;
            ctx.shadowColor = `hsla(${hue}, 85%, 60%, 0.5)`;
          } else {
            ctx.shadowBlur = 0;
          }

          // Draw the bar (bottom up)
          ctx.fillRect(x, height - barHeight, barWidth - 3, barHeight);

          x += barWidth;
        }
        ctx.shadowBlur = 0;
      } else {
        // --- SIMULATED FLUID WAVE VISUALIZATION (YouTube / Local Video / Idle) ---
        const time = Date.now() * 0.0035;
        const baseAmp = isPlaying ? (volume / 100) * 45 : 3;
        
        ctx.shadowBlur = 10;
        
        const waves = [
          { color: 'rgba(139, 92, 246, 0.65)', phase: 0, freq: 0.01, amp: baseAmp * 1.0 },     // Cyan-purple
          { color: 'rgba(236, 72, 153, 0.55)', phase: 2, freq: 0.015, amp: baseAmp * 0.7 },    // Magenta
          { color: 'rgba(6, 182, 212, 0.55)', phase: 4, freq: 0.008, amp: baseAmp * 1.2 }     // Cyan
        ];

        waves.forEach(w => {
          ctx.strokeStyle = w.color;
          ctx.shadowColor = w.color;
          ctx.lineWidth = isPlaying ? 3 : 1.5;
          ctx.beginPath();
          
          for (let x = 0; x < width; x += 4) {
            // Apply a bell curve wrapper so lines taper to 0 at screen edges
            const taper = Math.sin((x / width) * Math.PI);
            const y = height / 2 + Math.sin(x * w.freq - time + w.phase) * w.amp * taper;
            
            if (x === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        });
        
        ctx.shadowBlur = 0;
      }
    };
    
    draw();
  }
};
