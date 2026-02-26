/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Bluetooth, 
  BluetoothOff, 
  Thermometer, 
  Activity, 
  AlertCircle,
  RefreshCw,
  Info
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';

// micro:bit UART Service UUIDs
const UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const TX_CHARACTERISTIC_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';

interface TempData {
  time: string;
  value: number;
  timestamp: number;
}
// ... 前面是 import 语句 ...

// --- 就在这里粘贴 (大约第 34 行开始) ---
let audioCtx = null;

const triggerHardAlarm = () => {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        oscillator.type = 'sawtooth'; 
        oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.5);

        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.5);
    } catch (e) {
        console.error("音频启动失败:", e);
    }
};

// 下面紧跟着原来的 export default function App() { ...

export default function App() {
  const [device, setDevice] = useState<BluetoothDevice | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [currentTemp, setCurrentTemp] = useState<number | null>(null);
  const [history, setHistory] = useState<TempData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAlarm, setShowAlarm] = useState(false);
  
  const [isSupported, setIsSupported] = useState(true);

  const characteristicRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);

  // Check for Web Bluetooth support
  useEffect(() => {
    if (!navigator.bluetooth) {
      setIsSupported(false);
      setError('您的浏览器不支持 Web Bluetooth API。请使用 Chrome、Edge 或 Opera。');
    }
  }, []);

  const handleBluetoothData = useCallback((event: Event) => {
    const characteristic = event.target as BluetoothRemoteGATTCharacteristic;
    const value = characteristic.value;
    if (!value) return;

    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(value);
    
    // Handle ALARM
    if (text.includes('ALARM')) {
      setShowAlarm(true);
	  triggerHardAlarm();
    }

    // Match format "TEMP:25" or similar
    const match = text.match(/TEMP:(\d+(\.\d+)?)/);
    if (match) {
      const tempValue = parseFloat(match[1]);
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      
      setCurrentTemp(tempValue);
      setHistory(prev => {
        const newHistory = [...prev, { 
          time: timeStr, 
          value: tempValue, 
          timestamp: now.getTime() 
        }];
        // Keep last 30 data points for the chart
        return newHistory.slice(-30);
      });
    }
  }, []);

  const connect = async () => {
    setError(null);
    setIsConnecting(true);
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [UART_SERVICE_UUID]
      });

      setDevice(device);
      device.addEventListener('gattserverdisconnected', onDisconnected);

      const server = await device.gatt?.connect();
      const service = await server?.getPrimaryService(UART_SERVICE_UUID);
      const characteristic = await service?.getCharacteristic(TX_CHARACTERISTIC_UUID);

      if (characteristic) {
        characteristicRef.current = characteristic;
        await characteristic.startNotifications();
        characteristic.addEventListener('characteristicvaluechanged', handleBluetoothData);
        setIsConnected(true);
      }
    } catch (err: any) {
      console.error(err);
      if (err.name !== 'NotFoundError') {
        setError(`连接失败: ${err.message}`);
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnect = () => {
    if (device && device.gatt?.connected) {
      device.gatt.disconnect();
    }
    onDisconnected();
  };

  const onDisconnected = () => {
    setIsConnected(false);
    setDevice(null);
    setCurrentTemp(null);
    characteristicRef.current = null;
  };

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-slate-200 font-sans selection:bg-cyan-500/30">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-cyan-500/10 blur-[120px] rounded-full" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[40%] h-[40%] bg-blue-600/10 blur-[120px] rounded-full" />
      </div>

      <main className="relative z-10 max-w-5xl mx-auto px-6 py-12">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
          <div>
            <motion.h1 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-4xl font-bold tracking-tight text-white mb-2"
            >
              micro:bit <span className="text-cyan-400">Temp</span> Monitor
            </motion.h1>
            <p className="text-slate-400 flex items-center gap-2">
              <Activity size={16} className="text-cyan-500" />
              实时环境温度监测系统
            </p>
          </div>

          <div className="flex items-center gap-4">
            {!isSupported ? (
              <div className="px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-full text-red-400 text-sm flex items-center gap-2">
                <AlertCircle size={16} />
                浏览器不支持蓝牙
              </div>
            ) : isConnected ? (
              <button
                onClick={disconnect}
                className="group px-6 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-full transition-all flex items-center gap-2 text-sm font-medium"
              >
                <BluetoothOff size={18} className="text-slate-400 group-hover:text-red-400 transition-colors" />
                断开连接
              </button>
            ) : (
              <button
                onClick={connect}
                disabled={isConnecting}
                className="px-6 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:bg-cyan-800 disabled:cursor-not-allowed text-black rounded-full transition-all flex items-center gap-2 text-sm font-bold shadow-[0_0_20px_rgba(6,182,212,0.3)]"
              >
                {isConnecting ? (
                  <RefreshCw size={18} className="animate-spin" />
                ) : (
                  <Bluetooth size={18} />
                )}
                {isConnecting ? '正在连接...' : '连接 micro:bit'}
              </button>
            )}
          </div>
        </header>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-8 overflow-hidden"
            >
              <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-start gap-3 text-red-400">
                <AlertCircle size={20} className="shrink-0 mt-0.5" />
                <p className="text-sm">{error}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Alarm Message */}
        <AnimatePresence>
          {showAlarm && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="mb-8"
            >
              <div className="p-6 bg-red-600 border border-red-500 rounded-[2rem] shadow-[0_0_40px_rgba(220,38,38,0.4)] flex items-center justify-between gap-4 text-white">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-white/20 rounded-2xl animate-pulse">
                    <AlertCircle size={24} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold">系统警报 (ALARM)</h3>
                    <p className="text-white/80 text-sm">检测到异常状态，请立即检查 micro:bit 设备！</p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowAlarm(false)}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-full text-sm font-bold transition-colors"
                >
                  忽略
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Main Temp Card */}
          <motion.div 
            layout
            className="lg:col-span-1 p-8 bg-slate-900/40 border border-white/5 backdrop-blur-xl rounded-[2rem] flex flex-col items-center justify-center relative overflow-hidden group"
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
            
            <div className="p-4 bg-cyan-500/10 rounded-2xl mb-6">
              <Thermometer size={32} className="text-cyan-400" />
            </div>
            
            <h2 className="text-slate-400 text-sm font-semibold uppercase tracking-widest mb-2">当前实时温度</h2>
            
            <div className="flex items-baseline gap-1">
              <span className="text-8xl font-black tracking-tighter text-white">
                {currentTemp !== null ? currentTemp.toFixed(1) : '--'}
              </span>
              <span className="text-3xl font-bold text-cyan-500">°C</span>
            </div>

            <div className="mt-8 w-full pt-8 border-t border-white/5 flex justify-between items-center">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">状态</span>
                <span className={`text-xs font-medium flex items-center gap-1.5 ${isConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`} />
                  {isConnected ? '已连接' : '未连接'}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">更新频率</span>
                <span className="text-xs font-medium text-slate-300">~1.0 Hz</span>
              </div>
            </div>
          </motion.div>

          {/* Chart Card */}
          <motion.div 
            layout
            className="lg:col-span-2 p-8 bg-slate-900/40 border border-white/5 backdrop-blur-xl rounded-[2rem] flex flex-col"
          >
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Activity size={20} className="text-cyan-500" />
                温度趋势分析
              </h2>
              <div className="px-3 py-1 bg-white/5 rounded-full text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                实时数据流
              </div>
            </div>

            <div className="flex-grow min-h-[300px] w-full">
              {history.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={history}>
                    <defs>
                      <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
                    <XAxis 
                      dataKey="time" 
                      stroke="#475569" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false}
                      minTickGap={30}
                    />
                    <YAxis 
                      stroke="#475569" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false}
                      domain={['auto', 'auto']}
                      tickFormatter={(val) => `${val}°`}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#1e293b', 
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '12px',
                        fontSize: '12px'
                      }}
                      itemStyle={{ color: '#22d3ee' }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="value" 
                      stroke="#22d3ee" 
                      strokeWidth={3}
                      fillOpacity={1} 
                      fill="url(#colorValue)" 
                      animationDuration={300}
                      isAnimationActive={false} // Disable animation for smoother real-time updates
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-4">
                  <div className="w-16 h-16 rounded-full border-2 border-dashed border-slate-800 flex items-center justify-center">
                    <Activity size={24} className="opacity-20" />
                  </div>
                  <p className="text-sm">等待数据输入...</p>
                </div>
              )}
            </div>
          </motion.div>

        </div>

        {/* Footer Info */}
        <footer className="mt-12 pt-8 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Info size={14} />
              <span>Service: UART (6e400001)</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <div className="w-2 h-2 rounded-full bg-cyan-500/20 border border-cyan-500/40" />
              <span>TX: 6e400002</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-600 font-medium uppercase tracking-widest">
            Designed for BBC micro:bit v2
          </p>
        </footer>
      </main>
    </div>
  );
}
