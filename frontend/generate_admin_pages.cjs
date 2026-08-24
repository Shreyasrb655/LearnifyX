const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'src/pages/admin');
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const pages = ['Subjects', 'Topics', 'Resources', 'Quizzes', 'Questions', 'Students'];

for (const p of pages) {
  const content = `import React, { useState, useEffect } from 'react';
import { adminService } from '../../services/admin.service.js';
import api from '../../services/api.js';

export default function Admin${p}Page() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      let data;
      // Some endpoints might be under global space instead of adminService directly, or require specific handling
      if ('${p}' === 'Subjects') {
        const res = await api.get('/subjects');
        data = res.data.data;
      } else if ('${p}' === 'Topics') {
        const res = await api.get('/topics');
        data = res.data.data;
      } else {
        data = await adminService.get${p}();
      }
      setItems(data?.students || data || []);
    } catch (err) {
      setError('Failed to fetch ${p.toLowerCase()}');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this?')) return;
    try {
      await adminService.delete${p.replace(/s$/, '')}(id);
      fetchData();
    } catch (err) {
      alert('Delete failed');
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading ${p}...</div>;
  if (error) return <div className="p-8 text-center text-red-500">{error}</div>;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">${p}</h1>
        <button className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50" disabled>Add New (Stub)</button>
      </div>
      
      {items.length === 0 ? (
        <div className="text-center p-8 text-slate-500">No ${p.toLowerCase()} found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Name/Title</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className="border-b border-slate-100 dark:border-slate-700/50">
                  <td className="py-3 px-4">{item.id}</td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-200">
                    {item.name || item.title || item.question_text || item.email || 'Untitled'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button onClick={() => handleDelete(item.id)} className="text-red-500 hover:text-red-700 text-sm font-medium">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
`;
  fs.writeFileSync(path.join(dir, `Admin${p}Page.jsx`), content);
}
console.log('Generated basic CRUD pages.');
